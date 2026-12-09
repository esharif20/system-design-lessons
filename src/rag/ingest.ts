// Indexes one book: chunk, add context sentences, embed, write to book_chunk. Prints a cost estimate
// first and spends nothing without --yes; stops at --max-gbp; records the real spend in the ledger
// as purpose "ingest". Prints counts and pounds only, never book text (ADR 0008).
import type { LanguageModel } from "ai";
import { gbpToMicros } from "@/src/budget/budget.config";
import { admitIngest, recordIngest, type LedgerDeps } from "@/src/budget/ledger";
import { approxTokens, costMicros, priceOf, type Usage } from "@/src/budget/prices";
import { formatGbp } from "@/src/contracts";
import { chunkBook, type BookSource } from "./chunk";
import { CONTEXT_INSTRUCTIONS, CONTEXT_MAX_OUTPUT, CONTEXT_MODEL, chapterPrompt, contextualiseChapter, passagePrompt } from "./context";
import { EMBED_MODEL, documentText, type DocEmbedder } from "./embed";
import { replaceBook } from "./store";
import type { Chunk } from "./types";

export const DEFAULT_MAX_GBP = 3;
const RECORD_EVERY = 10; // context replies between ledger updates

export type IngestDeps = LedgerDeps & {
  readBook: (book: string) => Promise<BookSource>;
  contextModel: LanguageModel;
  embedDocs: DocEmbedder;
  print: (line: string) => void;
};
export type IngestOpts = { book: string; yes: boolean; maxGbp: number };
export type IngestResult = { status: "estimated" | "refused" | "indexed" | "stopped"; chunks: number; estimateMicros: number; spentMicros: number };

type Draft = Omit<Chunk, "context">;
type Chapter = { chapter: number; title: string; chunks: Draft[] };

export class SpendCapReached extends Error {}

// An upper estimate: tokens at 3 characters each (English is nearer 4), each chapter written to the
// cache once and read once per chunk, every reply at its maximum length.
export function estimateIngest(chapters: Chapter[]): { contextMicros: number; embedMicros: number; embedTokens: number } {
  const haiku = priceOf(CONTEXT_MODEL);
  let context = 0;
  let embedTokens = 0;
  for (const ch of chapters) {
    const prefix = approxTokens(CONTEXT_INSTRUCTIONS + chapterPrompt(ch.title, ch.chunks));
    if (prefix > (haiku.longContextAbove ?? Infinity)) throw new Error(`chapter ${ch.chapter} is over Haiku's long-context line; split it`);
    context += prefix * haiku.cacheWrite;
    for (const c of ch.chunks) {
      context += prefix * haiku.cacheRead + approxTokens(passagePrompt(c)) * haiku.input + CONTEXT_MAX_OUTPUT * haiku.output;
      embedTokens += approxTokens(documentText({ ...c, context: "x".repeat(CONTEXT_MAX_OUTPUT * 3) }));
    }
  }
  return { contextMicros: Math.ceil(context), embedMicros: Math.ceil(embedTokens * priceOf(EMBED_MODEL).input), embedTokens };
}

const byChapter = (drafts: Draft[], titles: Map<number, string>): Chapter[] => {
  const map = new Map<number, Draft[]>();
  for (const d of drafts) map.set(d.chapter, [...(map.get(d.chapter) ?? []), d]);
  return [...map].map(([chapter, chunks]) => ({ chapter, title: titles.get(chapter) ?? chunks[0].section, chunks }));
};

const pounds = (micros: number) => formatGbp(micros / 1_000_000);

export async function runIngest(deps: IngestDeps, opts: IngestOpts): Promise<IngestResult> {
  const source = await deps.readBook(opts.book);
  const missing: string[] = [];
  const drafts = chunkBook(opts.book, source, { onMissingHeading: (title, page) => missing.push(`"${title}" (PDF p. ${page})`) });
  if (drafts.length === 0) throw new Error(`no chapters found in ${opts.book}: does the PDF have an outline?`);
  const titles = new Map(drafts.filter((d) => d.id.endsWith(".001")).map((d) => [d.chapter, d.section]));
  const chapters = byChapter(drafts, titles);
  const est = estimateIngest(chapters);
  const estimate = est.contextMicros + est.embedMicros;
  const cap = gbpToMicros(opts.maxGbp);
  const result = (status: IngestResult["status"], spentMicros = 0): IngestResult => ({ status, chunks: drafts.length, estimateMicros: estimate, spentMicros });

  deps.print(`${opts.book}: ${drafts.length} chunks in ${chapters.length} chapters, about ${est.embedTokens.toLocaleString("en-GB")} tokens to embed`);
  if (missing.length) deps.print(`headings not found on their page, so split at a page start: ${missing.join(", ")}`);
  deps.print(`estimate (upper): ${pounds(estimate)} = context sentences ${pounds(est.contextMicros)} (${CONTEXT_MODEL}) + embeddings ${pounds(est.embedMicros)} (${EMBED_MODEL}, batch); cap ${pounds(cap)}`);
  if (estimate > cap) {
    deps.print(`refused: the estimate is over --max-gbp ${opts.maxGbp}`);
    return result("refused");
  }
  if (!opts.yes) {
    deps.print("nothing spent: run again with --yes to index");
    return result("estimated");
  }

  // Admitted once against the monthly cap; spend then goes into one settled ledger row per model,
  // raised every few replies, so a killed run leaves its spend recorded and nothing reserved.
  await admitIngest(deps, { userId: null, worstCaseMicros: estimate });
  const usages: Usage[] = [];
  let spent = 0;
  let ctxRow: string | undefined;
  let recording = Promise.resolve();
  const recordContext = () => {
    const snapshot = [...usages];
    recording = recording.then(async () => {
      ctxRow = (await recordIngest(deps, { id: ctxRow, userId: null, model: CONTEXT_MODEL, usage: snapshot })).id;
    });
    return recording;
  };

  // Each reply's cost counts as it arrives; the run stops once spend so far plus the embedding
  // estimate would pass the cap.
  const contexts = new Map<string, string>();
  try {
    for (const ch of chapters) {
      const sentences = await contextualiseChapter(
        {
          model: deps.contextModel,
          onUsage: (u) => {
            usages.push(u);
            spent += costMicros(CONTEXT_MODEL, u);
            // A failed update surfaces at the final await of the same chain.
            if (usages.length % RECORD_EVERY === 0) recordContext().catch(() => {});
            if (spent + est.embedMicros > cap) throw new SpendCapReached(`stopped at the --max-gbp cap after ${pounds(spent)} on context sentences`);
          },
        },
        ch.title,
        ch.chunks,
      );
      ch.chunks.forEach((c, i) => contexts.set(c.id, sentences[i]));
      deps.print(`context sentences: chapter ${ch.chapter} done (${ch.chunks.length}), ${pounds(spent)} so far`);
    }
  } catch (e) {
    if (usages.length) await recordContext();
    if (e instanceof SpendCapReached) {
      deps.print(`${e.message}; nothing written to the index`);
      return result("stopped", spent);
    }
    throw e;
  }
  if (usages.length) await recordContext();

  const chunks: Chunk[] = drafts.map((d) => ({ ...d, context: contexts.get(d.id) ?? "" }));
  let embedded: Awaited<ReturnType<DocEmbedder>>;
  try {
    embedded = await deps.embedDocs(chunks.map(documentText));
  } catch (e) {
    // The batch may have run before the failure: record its estimate.
    await recordIngest(deps, { userId: null, model: EMBED_MODEL, usage: [{ inputTokens: est.embedTokens, outputTokens: 0 }] });
    throw e;
  }
  const embedSpend = await recordIngest(deps, { userId: null, model: EMBED_MODEL, usage: [{ inputTokens: embedded.tokens ?? est.embedTokens, outputTokens: 0 }] });
  spent += embedSpend.costMicros;

  await replaceBook(
    deps.db,
    opts.book,
    chunks.map((c, i) => ({ ...c, embedding: embedded.vectors[i] })),
  );
  deps.print(`indexed ${chunks.length} chunks of ${opts.book}; spent ${pounds(spent)} (in the ledger as "ingest")`);
  return result("indexed", spent);
}
