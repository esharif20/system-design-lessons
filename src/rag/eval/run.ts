// `pnpm rag:eval`: recall@1/5/10 and MRR on evals/rag/questions.json for keyword, vector, hybrid,
// hybrid without context sentences, and Gemini File Search as the managed baseline (ADR 0006, GH-32).
// Prints an estimate first and spends nothing without --yes; records spend in the ledger as "eval".
// Output, to the terminal and evals/REPORT.md, is question ids, ranks and scores only: never text.
import { safeError } from "../errors";
import { sql } from "drizzle-orm";
import { gbpToMicros } from "@/src/budget/budget.config";
import { admitIngest, recordIngest, type LedgerDeps } from "@/src/budget/ledger";
import { approxTokens, costMicros, priceOf, type Usage } from "@/src/budget/prices";
import { formatGbp } from "@/src/contracts";
import { bookChunk } from "@/src/db/schema";
import { BatchRefused, EMBED_MODEL, documentText, type DocEmbedder } from "../embed";
import { createRetriever, fuseRrf } from "../store";
import type { Hit } from "../types";
import { FILE_SEARCH_INDEX_MODEL, FILE_SEARCH_MODEL, type fileSearchClient } from "./fileSearch";
import { scoreArm, TOP, type ArmScore, type Span } from "./metrics";

export type Question = { id: string; chapter: number; question: string; pages: number[] };
export const ARMS = ["keyword", "vector", "hybrid", "hybrid-no-context", "file-search"] as const;
export type Arm = (typeof ARMS)[number];

const QUERY_EMBED_MODEL = "gemini-embedding-2-online";
const CANDIDATES = 50;
// Upper bounds per File Search question: retrieved chunks are billed as input.
const FS_INPUT_PER_QUESTION = 10_000;
const FS_OUTPUT_PER_QUESTION = 600;

export type EvalDeps = LedgerDeps & {
  print: (line: string) => void;
  embedQuery: (q: string) => Promise<{ vector: number[]; tokens: number | undefined }>;
  embedDocs: DocEmbedder;
  // Used when Gemini refuses the batch (a quota): the same model online, at twice the price.
  embedDocsOnline?: DocEmbedder;
  // Text-only embeddings kept between runs, keyed by chunk id with a text fingerprint.
  vectorCache: { load(): Promise<Map<string, { key: string; vector: number[] }>>; save(m: Map<string, { key: string; vector: number[] }>): Promise<void> };
  fileSearch?: { client: ReturnType<typeof fileSearchClient>; pdf: () => Promise<Uint8Array> };
};
export type EvalOpts = { book: string; questions: Question[]; yes: boolean; maxGbp: number; fileSearch: boolean };
export type EvalResult = { status: "estimated" | "refused" | "done"; scores: Partial<Record<Arm, ArmScore>>; estimateMicros: number; spentMicros: number };

type Row = Span & { id: string; section: string; text: string };

const pounds = (micros: number) => formatGbp(micros / 1_000_000);
const fingerprint = (r: Row) => `${r.section}|${r.text.length}|${hash(r.text)}`;
function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

export async function runEval(deps: EvalDeps, opts: EvalOpts): Promise<EvalResult> {
  const rows: Row[] = await deps.db
    .select({ id: bookChunk.id, section: bookChunk.section, text: bookChunk.text, pageStart: bookChunk.pageStart, pageEnd: bookChunk.pageEnd })
    .from(bookChunk)
    .where(sql`${bookChunk.book} = ${opts.book}`);
  if (rows.length === 0) throw new Error(`${opts.book} is not indexed: run rag:ingest first`);

  // The no-context arm needs text-only embeddings; cached ones are reused when the text is unchanged.
  const cache = await deps.vectorCache.load();
  const uncached = rows.filter((r) => cache.get(r.id)?.key !== fingerprint(r));

  const queryTokens = opts.questions.reduce((s, q) => s + approxTokens(q.question) + 20, 0);
  const docTokens = uncached.reduce((s, r) => s + approxTokens(documentText({ ...r, context: "" })), 0);
  const bookTokens = Math.ceil(rows.reduce((s, r) => s + approxTokens(r.text), 0) * 1.5); // the PDF also holds notes, index and glossary
  const est = {
    query: Math.ceil(queryTokens * priceOf(QUERY_EMBED_MODEL).input),
    // At the online rate: the batch may be refused and the online fallback used.
    docs: Math.ceil(docTokens * priceOf(QUERY_EMBED_MODEL).input),
    fsIndex: opts.fileSearch ? Math.ceil(bookTokens * priceOf(FILE_SEARCH_INDEX_MODEL).input) : 0,
    fsAsk: opts.fileSearch ? opts.questions.length * Math.ceil(FS_INPUT_PER_QUESTION * priceOf(FILE_SEARCH_MODEL).input + FS_OUTPUT_PER_QUESTION * priceOf(FILE_SEARCH_MODEL).output) : 0,
  };
  const estimate = est.query + est.docs + est.fsIndex + est.fsAsk;
  const cap = gbpToMicros(opts.maxGbp);
  const result = (status: EvalResult["status"], scores: EvalResult["scores"] = {}, spentMicros = 0): EvalResult => ({ status, scores, estimateMicros: estimate, spentMicros });

  deps.print(`${opts.book}: ${opts.questions.length} questions, ${rows.length} chunks (${uncached.length} need text-only embeddings)`);
  deps.print(
    `estimate (upper): ${pounds(estimate)} = query embeddings ${pounds(est.query)} + text-only embeddings ${pounds(est.docs)}` +
      (opts.fileSearch ? ` + File Search index ${pounds(est.fsIndex)} + File Search questions ${pounds(est.fsAsk)}` : "") +
      `; cap ${pounds(cap)}`,
  );
  if (estimate > cap) {
    deps.print(`refused: the estimate is over --max-gbp ${opts.maxGbp}`);
    return result("refused");
  }
  if (!opts.yes) {
    deps.print("nothing spent: run again with --yes");
    return result("estimated");
  }
  await admitIngest(deps, { userId: null, worstCaseMicros: estimate });
  let spent = 0;
  const record = async (model: string, usage: Usage[]) => {
    if (usage.length) spent += (await recordIngest(deps, { userId: null, purpose: "eval", model, usage })).costMicros;
  };

  // One embedding per question, shared by every arm that needs one.
  const qvec = new Map<string, number[]>();
  const qUsage: Usage[] = [];
  try {
    for (const q of opts.questions) {
      const r = await deps.embedQuery(q.question);
      qvec.set(q.question, r.vector);
      qUsage.push({ inputTokens: Number.isFinite(r.tokens) ? r.tokens! : approxTokens(q.question) + 20, outputTokens: 0 });
    }
  } finally {
    await record(QUERY_EMBED_MODEL, qUsage);
  }
  const embedOf = async (q: string) => {
    const v = qvec.get(q);
    if (!v) throw new Error("question without an embedding");
    return v;
  };

  if (uncached.length) {
    const texts = uncached.map((r) => documentText({ ...r, context: "" }));
    let embedded: Awaited<ReturnType<DocEmbedder>>;
    let model = EMBED_MODEL;
    try {
      embedded = await deps.embedDocs(texts);
    } catch (e) {
      // A batch that ran before failing may be billed: record its estimate. A refused one never ran.
      if (!(e instanceof BatchRefused)) {
        await record(EMBED_MODEL, [{ inputTokens: docTokens, outputTokens: 0 }]);
        throw e;
      }
      if (!deps.embedDocsOnline) throw e;
      deps.print(`${e.message}: batch was refused; embedding online at the online rate`);
      model = QUERY_EMBED_MODEL;
      try {
        embedded = await deps.embedDocsOnline(texts);
      } catch (e2) {
        await record(model, [{ inputTokens: docTokens, outputTokens: 0 }]);
        throw e2;
      }
    }
    await record(model, [{ inputTokens: Number.isFinite(embedded.tokens) ? embedded.tokens! : docTokens, outputTokens: 0 }]);
    uncached.forEach((r, i) => cache.set(r.id, { key: fingerprint(r), vector: embedded.vectors[i] }));
    await deps.vectorCache.save(cache);
  }

  const retriever = createRetriever(deps.db, embedOf);
  const runs: Partial<Record<Arm, { id: string; ranked: Span[] }[]>> = { keyword: [], vector: [], hybrid: [], "hybrid-no-context": [] };
  for (const q of opts.questions) {
    for (const mode of ["keyword", "vector", "hybrid"] as const) runs[mode]!.push({ id: q.id, ranked: await retriever.retrieve(q.question, { book: opts.book, k: TOP, mode }) });
    const kw = await keywordTextOnly(deps, opts.book, q.question);
    const v = qvec.get(q.question)!;
    const vec = rows
      .map((r) => ({ r, score: dot(v, cache.get(r.id)!.vector) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, CANDIDATES)
      .map(({ r, score }) => asHit(r, opts.book, score));
    runs["hybrid-no-context"]!.push({ id: q.id, ranked: fuseRrf([kw, vec], TOP) });
  }

  if (opts.fileSearch && deps.fileSearch) runs["file-search"] = await fileSearchRun(deps, opts, est, cap, () => spent, record);

  const scores: Partial<Record<Arm, ArmScore>> = {};
  for (const arm of ARMS) if (runs[arm]) scores[arm] = scoreArm(runs[arm]!, opts.questions);
  for (const line of scoreLines(scores)) deps.print(line);
  deps.print(`spent ${pounds(spent)} (in the ledger as "eval")`);
  return result("done", scores, spent);
}

const asHit = (r: Row, book: string, score: number): Omit<Hit, "rank"> => ({ id: r.id, book, chapter: 0, section: r.section, pageStart: r.pageStart, pageEnd: r.pageEnd, text: "", score });

// The keyword arm without context sentences: the same query rewrite as store.ts, over text alone.
async function keywordTextOnly(deps: EvalDeps, book: string, query: string): Promise<Omit<Hit, "rank">[]> {
  const web = sql`websearch_to_tsquery('english', ${query})`;
  const q = query.includes('"') ? web : sql`(case when strpos(${web}::text, '!') > 0 then ${web} else replace(${web}::text, ' & ', ' | ')::tsquery end)`;
  const tsv = sql`to_tsvector('english', ${bookChunk.text})`;
  const rows = await deps.db
    .select({ id: bookChunk.id, section: bookChunk.section, pageStart: bookChunk.pageStart, pageEnd: bookChunk.pageEnd, score: sql<number>`ts_rank(${tsv}, ${q})` })
    .from(bookChunk)
    .where(sql`${bookChunk.book} = ${book} and ${tsv} @@ ${q}`)
    .orderBy(sql`ts_rank(${tsv}, ${q}) desc`, bookChunk.id)
    .limit(CANDIDATES);
  return rows.map((r) => ({ id: r.id, book, chapter: 0, section: r.section, pageStart: r.pageStart, pageEnd: r.pageEnd, text: "", score: Number(r.score) }));
}

// Indexes the PDF in a fresh store, asks every question, and always deletes the file and the store.
async function fileSearchRun(
  deps: EvalDeps,
  opts: EvalOpts,
  est: { fsIndex: number; fsAsk: number },
  cap: number,
  spentSoFar: () => number,
  record: (model: string, usage: Usage[]) => Promise<void>,
): Promise<{ id: string; ranked: Span[] }[]> {
  const fs = deps.fileSearch!.client;
  const out: { id: string; ranked: Span[] }[] = [];
  let store: string | undefined;
  let file: string | undefined;
  const asked: Usage[] = [];
  try {
    store = await fs.createStore(`sdm-eval-${opts.book}`);
    file = await fs.uploadPdf(await deps.fileSearch!.pdf(), `${opts.book}.pdf`);
    await fs.importFile(store, file);
    // Google reports no token count for indexing, so it is recorded at its estimate.
    await record(FILE_SEARCH_INDEX_MODEL, [{ inputTokens: Math.ceil(est.fsIndex / priceOf(FILE_SEARCH_INDEX_MODEL).input), outputTokens: 0 }]);
    const perQuestion = est.fsAsk / opts.questions.length;
    for (const [i, q] of opts.questions.entries()) {
      const askedCost = asked.length ? costMicros(FILE_SEARCH_MODEL, asked) : 0;
      if (spentSoFar() + askedCost + perQuestion > cap) {
        deps.print(`File Search stopped at the cap after ${i} questions`);
        break;
      }
      const a = await fs.ask(store, q.question);
      asked.push({ inputTokens: a.inputTokens, outputTokens: a.outputTokens });
      out.push({ id: q.id, ranked: a.pages.map((p) => ({ pageStart: p, pageEnd: p })) });
    }
  } finally {
    await record(FILE_SEARCH_MODEL, asked);
    if (file) {
      await fs.deleteFile(file).then(
        () => deps.print(`deleted the uploaded file ${file}`),
        (e: Error) => deps.print(`could not delete the uploaded file ${file}: ${safeError(e)}; delete it by hand`),
      );
    }
    if (store) {
      await fs.deleteStore(store).then(
        () => deps.print(`deleted the File Search store ${store}`),
        (e: Error) => deps.print(`could not delete the File Search store ${store}: ${safeError(e)}; delete it by hand`),
      );
    }
  }
  return out;
}

const pct = (x: number) => `${(x * 100).toFixed(0)}%`;

export function scoreLines(scores: Partial<Record<Arm, ArmScore>>): string[] {
  const lines = ["arm                 recall@1  recall@5  recall@10  MRR@10"];
  for (const arm of ARMS) {
    const s = scores[arm];
    if (s) lines.push(`${arm.padEnd(20)}${pct(s.recall1).padStart(8)}${pct(s.recall5).padStart(10)}${pct(s.recall10).padStart(11)}${s.mrr.toFixed(3).padStart(8)}`);
  }
  return lines;
}
