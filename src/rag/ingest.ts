// Indexes one book: chunk, add context sentences, embed, write to book_chunk. Prints a cost estimate
// first and spends nothing without --yes; stops at --max-gbp; records the real spend in the ledger
// as purpose "ingest". Prints counts and pounds only, never book text (ADR 0008).
import type { LanguageModel } from "ai";
import { gbpToMicros } from "@/src/budget/budget.config";
import { reserve, settle, type LedgerDeps } from "@/src/budget/ledger";
import { approxTokens, costMicros, priceOf, type Usage } from "@/src/budget/prices";
import { formatGbp } from "@/src/contracts";
import { chunkBook, type BookSource } from "./chunk";
import { CONTEXT_INSTRUCTIONS, CONTEXT_MAX_OUTPUT, CONTEXT_MODEL, chapterPrompt, contextualiseChapter, passagePrompt } from "./context";
import { EMBED_MODEL, documentText, type DocEmbedder } from "./embed";
import { replaceBook } from "./store";
import type { Chunk } from "./types";

export const DEFAULT_MAX_GBP = 3;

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
  const drafts = chunkBook(opts.book, source);
  if (drafts.length === 0) throw new Error(`no chapters found in ${opts.book}: does the PDF have an outline?`);
  const titles = new Map(drafts.filter((d) => d.id.endsWith(".001")).map((d) => [d.chapter, d.section]));
  const chapters = byChapter(drafts, titles);
  const est = estimateIngest(chapters);
  const estimate = est.contextMicros + est.embedMicros;
  const cap = gbpToMicros(opts.maxGbp);
  const result = (status: IngestResult["status"], spentMicros = 0): IngestResult => ({ status, chunks: drafts.length, estimateMicros: estimate, spentMicros });

  deps.print(`${opts.book}: ${drafts.length} chunks in ${chapters.length} chapters, about ${est.embedTokens.toLocaleString("en-GB")} tokens to embed`);
  deps.print(`estimate (upper): ${pounds(estimate)} = context sentences ${pounds(est.contextMicros)} (${CONTEXT_MODEL}) + embeddings ${pounds(est.embedMicros)} (${EMBED_MODEL}, batch); cap ${pounds(cap)}`);
  if (estimate > cap) {
    deps.print(`refused: the estimate is over --max-gbp ${opts.maxGbp}`);
    return result("refused");
  }
  if (!opts.yes) {
    deps.print("nothing spent: run again with --yes to index");
    return result("estimated");
  }

  // Context sentences, under one reservation at their estimate. Each reply's cost is counted as it
  // arrives; the run stops once spend so far plus the embedding estimate would pass the cap.
  const usages: Usage[] = [];
  let spent = 0;
  const ctxRes = await reserve(deps, { userId: null, owner: true, purpose: "ingest", model: CONTEXT_MODEL, worstCaseMicros: est.contextMicros });
  const contexts = new Map<string, string>();
  try {
    for (const ch of chapters) {
      const sentences = await contextualiseChapter(
        {
          model: deps.contextModel,
          onUsage: (u) => {
            usages.push(u);
            spent += costMicros(CONTEXT_MODEL, u);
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
    await settle(deps, ctxRes.id, usages.length ? usages : null);
    if (e instanceof SpendCapReached) {
      deps.print(`${e.message}; nothing written to the index`);
      return result("stopped", spent);
    }
    throw e;
  }
  spent = (await settle(deps, ctxRes.id, usages.length ? usages : null)).costMicros;

  const chunks: Chunk[] = drafts.map((d) => ({ ...d, context: contexts.get(d.id) ?? "" }));
  const embRes = await reserve(deps, { userId: null, owner: true, purpose: "ingest", model: EMBED_MODEL, worstCaseMicros: est.embedMicros });
  let embedded: Awaited<ReturnType<DocEmbedder>>;
  try {
    embedded = await deps.embedDocs(chunks.map(documentText));
  } catch (e) {
    await settle(deps, embRes.id, "reserved"); // a batch may have run before it failed
    throw e;
  }
  const embedUsage = embedded.tokens === undefined ? "reserved" : { inputTokens: embedded.tokens, outputTokens: 0 };
  spent += (await settle(deps, embRes.id, embedUsage)).costMicros;

  await replaceBook(
    deps.db,
    opts.book,
    chunks.map((c, i) => ({ ...c, embedding: embedded.vectors[i] })),
  );
  deps.print(`indexed ${chunks.length} chunks of ${opts.book}; spent ${pounds(spent)} (in the ledger as "ingest")`);
  return result("indexed", spent);
}
