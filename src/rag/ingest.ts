// Indexes one book: chunk, add context sentences, embed, write to book_chunk. Prints a cost estimate
// first and spends nothing without --yes; stops at --max-gbp; records the real spend in the ledger
// as purpose "ingest". Prints counts and pounds only, never book text (ADR 0008).
//
// Resumable: each context sentence is written to its chunk's row as soon as it is paid for, and a
// re-run reuses every stored sentence whose chunk text is unchanged and embeds only rows without an
// embedding, so a failure never pays twice.
import type { LanguageModel } from "ai";
import { gbpToMicros } from "@/src/budget/budget.config";
import { admitIngest, recordIngest, type LedgerDeps } from "@/src/budget/ledger";
import { approxTokens, costMicros, priceOf, type Usage } from "@/src/budget/prices";
import { formatGbp } from "@/src/contracts";
import { chunkBook, type BookSource } from "./chunk";
import { CONTEXT_INSTRUCTIONS, CONTEXT_MAX_OUTPUT, CONTEXT_MODEL, chapterPrompt, contextualiseChapter, passagePrompt } from "./context";
import { BatchRefused, EMBED_MODEL, documentText, type DocEmbedder } from "./embed";
import { pruneBook, saveChunk, saveEmbeddings, savePages, storedChunks } from "./store";
import type { Chunk } from "./types";

export const DEFAULT_MAX_GBP = 3;
const RECORD_EVERY = 10; // context replies between ledger updates

export type IngestDeps = LedgerDeps & {
  readBook: (book: string) => Promise<BookSource>;
  contextModel: LanguageModel;
  embedDocs: DocEmbedder;
  print: (line: string) => void;
  recordEvery?: number; // context replies between ledger updates (default RECORD_EVERY)
};
// context: write a Haiku context sentence per chunk. Off by default: on the GH-32 eval it made no
// measurable difference (ADR 0006 amendment, 2026-12-09); kept for later books to re-test.
export type IngestOpts = { book: string; yes: boolean; maxGbp: number; context?: boolean };
export type IngestResult = { status: "estimated" | "refused" | "indexed" | "stopped"; chunks: number; estimateMicros: number; spentMicros: number };

type Draft = Omit<Chunk, "context">;
type Chapter = { chapter: number; title: string; chunks: Draft[] };

export class SpendCapReached extends Error {}

// An upper estimate: tokens at 3 characters each (English is nearer 4), each chapter with work to do
// written to the cache once and read once per new sentence, every reply at its maximum length.
export function estimateIngest(
  chapters: Chapter[],
  needs: { context: (d: Draft) => boolean; embed: (d: Draft) => boolean } = { context: () => true, embed: () => true },
): { contextMicros: number; embedMicros: number; embedTokens: number } {
  const haiku = priceOf(CONTEXT_MODEL);
  let context = 0;
  let embedTokens = 0;
  for (const ch of chapters) {
    const todo = ch.chunks.filter(needs.context);
    if (todo.length) {
      const prefix = approxTokens(CONTEXT_INSTRUCTIONS + chapterPrompt(ch.title, ch.chunks));
      if (prefix > (haiku.longContextAbove ?? Infinity)) throw new Error(`chapter ${ch.chapter} is over Haiku's long-context line; split it`);
      context += prefix * haiku.cacheWrite;
      for (const c of todo) context += prefix * haiku.cacheRead + approxTokens(passagePrompt(c)) * haiku.input + CONTEXT_MAX_OUTPUT * haiku.output;
    }
    for (const c of ch.chunks.filter(needs.embed)) embedTokens += approxTokens(documentText({ ...c, context: "x".repeat(CONTEXT_MAX_OUTPUT * 3) }));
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

  // What earlier runs paid for: a stored sentence counts when its chunk's text and section are unchanged.
  const stored = await storedChunks(deps.db, opts.book);
  const contexts = new Map<string, string>();
  for (const d of drafts) {
    const s = stored.get(d.id);
    if (s && s.text === d.text && s.section === d.section && s.context) contexts.set(d.id, s.context);
  }
  const reused = new Set(contexts.keys());
  const unchanged = (d: Draft) => {
    const s = stored.get(d.id);
    return Boolean(s && s.text === d.text && s.section === d.section);
  };
  const needsContext = (d: Draft) => Boolean(opts.context) && !reused.has(d.id);
  const needsEmbed = (d: Draft) => needsContext(d) || !unchanged(d) || !stored.get(d.id)?.embedded;
  const est = estimateIngest(chapters, { context: needsContext, embed: needsEmbed });
  const estimate = est.contextMicros + est.embedMicros;
  const cap = gbpToMicros(opts.maxGbp);
  const result = (status: IngestResult["status"], spentMicros = 0): IngestResult => ({ status, chunks: drafts.length, estimateMicros: estimate, spentMicros });

  deps.print(`${opts.book}: ${drafts.length} chunks in ${chapters.length} chapters, about ${est.embedTokens.toLocaleString("en-GB")} tokens to embed`);
  if (reused.size) deps.print(`${reused.size} of ${drafts.length} context sentences already paid for; ${drafts.filter((d) => !needsEmbed(d)).length} chunks already embedded`);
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

  // Rows for chunks the chunker no longer makes go; reused rows take any new page data.
  const dropped = await pruneBook(deps.db, opts.book, drafts.map((d) => d.id));
  if (dropped) deps.print(`dropped ${dropped} stored chunks the chunker no longer makes`);
  await savePages(deps.db, drafts.filter(unchanged));
  // Without --context, new and changed chunks are stored with no sentence; earlier ones are kept.
  if (!opts.context) for (const d of drafts.filter((x) => !unchanged(x))) await saveChunk(deps.db, { ...d, context: "" });
  if (estimate === 0) {
    deps.print(`${opts.book} is fully indexed; nothing spent`);
    return result("indexed");
  }

  // Admitted once against the monthly cap; spend then goes into one settled ledger row per model,
  // raised every few replies, so a killed run leaves its spend recorded and nothing reserved.
  await admitIngest(deps, { userId: null, worstCaseMicros: estimate });
  const usages: Usage[] = [];
  let spent = 0;
  let ctxRow: string | undefined;
  // Each update writes the whole cumulative snapshot, so one failed update is healed by the next;
  // a failure never poisons the chain. Only the final update's failure is thrown.
  let recording: Promise<void> = Promise.resolve();
  const recordContext = () => {
    const snapshot = [...usages];
    recording = recording
      .catch(() => {})
      .then(async () => {
        ctxRow = (await recordIngest(deps, { id: ctxRow, userId: null, model: CONTEXT_MODEL, usage: snapshot })).id;
      });
    return recording;
  };
  const every = deps.recordEvery ?? RECORD_EVERY;

  // Each sentence is stored as soon as its reply arrives, then its cost is counted; the run stops
  // once spend so far plus the embedding estimate would pass the cap.
  try {
    for (const ch of chapters) {
      const todo = ch.chunks.filter(needsContext);
      if (!todo.length) continue;
      await contextualiseChapter(
        {
          model: deps.contextModel,
          onReply: async (c, sentence, u) => {
            usages.push(u);
            spent += costMicros(CONTEXT_MODEL, u);
            await saveChunk(deps.db, { ...c, context: sentence });
            contexts.set(c.id, sentence);
            // A failed update is retried by the next one, and the final one is awaited.
            if (usages.length % every === 0) recordContext().catch(() => {});
            if (spent + est.embedMicros > cap) throw new SpendCapReached(`stopped at the --max-gbp cap after ${pounds(spent)} on context sentences`);
          },
        },
        ch.title,
        ch.chunks,
        todo,
      );
      deps.print(`context sentences: chapter ${ch.chapter} done (${todo.length} new), ${pounds(spent)} so far`);
    }
  } catch (e) {
    if (usages.length) await recordContext();
    if (e instanceof SpendCapReached) {
      deps.print(`${e.message}; the sentences paid for are stored, and a re-run continues from them`);
      return result("stopped", spent);
    }
    throw e;
  }
  if (usages.length) await recordContext();

  const toEmbed: Chunk[] = drafts.filter(needsEmbed).map((d) => ({ ...d, context: contexts.get(d.id) ?? "" }));
  if (toEmbed.length) {
    let embedded: Awaited<ReturnType<DocEmbedder>>;
    try {
      embedded = await deps.embedDocs(toEmbed.map(documentText));
    } catch (e) {
      // The batch may have run before the failure: record its estimate. A refused one never ran.
      if (!(e instanceof BatchRefused)) await recordIngest(deps, { userId: null, model: EMBED_MODEL, usage: [{ inputTokens: est.embedTokens, outputTokens: 0 }] });
      throw e;
    }
    spent += (await recordIngest(deps, { userId: null, model: EMBED_MODEL, usage: [{ inputTokens: Number.isFinite(embedded.tokens) ? embedded.tokens! : est.embedTokens, outputTokens: 0 }] })).costMicros;
    await saveEmbeddings(
      deps.db,
      toEmbed.map((c, i) => ({ id: c.id, embedding: embedded.vectors[i] })),
    );
  }
  deps.print(`indexed ${drafts.length} chunks of ${opts.book} (${usages.length} new sentences, ${toEmbed.length} embedded)`);
  // Without DATABASE_URL the ledger row is in the local index's database, which no cap reads (db.ts).
  deps.print(`total spent this run: ${pounds(spent)} (ledger purpose "ingest"; log it if this was a local run)`);
  return result("indexed", spent);
}
