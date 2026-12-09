// Calibrates Ask the book's weak-retrieval gate (MIN_COSINE, src/rag/ask.ts; review F7): the top
// vector score of each eval question (the book answers them) against off-topic questions (it does
// not). Prints ids and scores only.
import { recordIngest, type LedgerDeps } from "@/src/budget/ledger";
import { approxTokens, type Usage } from "@/src/budget/prices";
import { createRetriever } from "../store";

export type GateResult = { threshold: number; inBookBlocked: number; offTopicPassed: number };
const QUERY_EMBED_MODEL = "gemini-embedding-2-online";

// Never block a question the book answers: the threshold is at most the weakest in-book score. When
// the two sets separate, it sits halfway between them.
export function pickThreshold(inBook: number[], offTopic: number[]): GateResult {
  const low = Math.min(...inBook);
  const high = Math.max(...offTopic);
  const threshold = high < low ? Number(((low + high) / 2).toFixed(3)) : low;
  return { threshold, inBookBlocked: inBook.filter((s) => s < threshold).length, offTopicPassed: offTopic.filter((s) => s >= threshold).length };
}

export function gateLines(inBook: Record<string, number>, offTopic: Record<string, number>, r: GateResult): string[] {
  return [
    ...Object.entries(inBook).map(([id, s]) => `gate: in-book ${id} ${s.toFixed(3)}`),
    ...Object.entries(offTopic).map(([id, s]) => `gate: off-topic ${id} ${s.toFixed(3)}`),
    `gate: threshold ${r.threshold.toFixed(3)} (in-book blocked ${r.inBookBlocked}, off-topic passed ${r.offTopicPassed})`,
  ];
}

export function gateReport(r: GateResult, current: number, counts: { inBook: number; offTopic: number }): string {
  return [
    "## Weak-retrieval gate",
    "",
    `Top vector score of the ${counts.inBook} eval questions against ${counts.offTopic} off-topic ones (evals/rag/off-topic.json), from \`pnpm rag:eval --gate\`.`,
    `Suggested MIN_COSINE ${r.threshold.toFixed(3)}: blocks ${r.inBookBlocked} in-book questions and lets ${r.offTopicPassed} off-topic ones through. The code uses ${current.toFixed(3)}.`,
    "",
  ].join("\n");
}

type Deps = LedgerDeps & { print: (l: string) => void; embedQuery: (q: string) => Promise<{ vector: number[]; tokens?: number }> };
type Q = { id: string; question: string };

export async function runGate(deps: Deps, opts: { book: string; inBook: Q[]; offTopic: Q[] }): Promise<{ result: GateResult; inBook: Record<string, number>; offTopic: Record<string, number> }> {
  const usage: Usage[] = [];
  const retriever = createRetriever(deps.db, async (q) => {
    const r = await deps.embedQuery(q);
    usage.push({ inputTokens: Number.isFinite(r.tokens) ? r.tokens! : approxTokens(q) + 20, outputTokens: 0 });
    return r.vector;
  });
  const top = async (qs: Q[]) => {
    const out: Record<string, number> = {};
    for (const q of qs) out[q.id] = (await retriever.retrieve(q.question, { book: opts.book, mode: "vector", k: 1 }))[0]?.score ?? 0;
    return out;
  };
  try {
    const inBook = await top(opts.inBook);
    const offTopic = await top(opts.offTopic);
    const result = pickThreshold(Object.values(inBook), Object.values(offTopic));
    for (const l of gateLines(inBook, offTopic, result)) deps.print(l);
    return { result, inBook, offTopic };
  } finally {
    if (usage.length) await recordIngest(deps, { userId: null, purpose: "eval", model: QUERY_EMBED_MODEL, usage });
  }
}
