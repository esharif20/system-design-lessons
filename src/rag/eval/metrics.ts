// Retrieval metrics over questions with known answer pages (ADR 0006: a step stays only if it
// improves recall@k). A hit is relevant when its PDF page range overlaps any answer page.
export type Span = { pageStart: number; pageEnd: number };
export type EvalQuestion = { id: string; pages: number[] };
export type ArmScore = { recall1: number; recall5: number; recall10: number; mrr: number; ranks: Record<string, number | null> };

export const TOP = 10;

export function firstRelevantRank(ranked: Span[], pages: number[]): number | null {
  const i = ranked.slice(0, TOP).findIndex((s) => pages.some((p) => p >= s.pageStart && p <= s.pageEnd));
  return i < 0 ? null : i + 1;
}

// Recall@k is the share of questions with a relevant hit in the top k (one answer location each, so
// this is the hit rate); MRR is over the top 10.
export function scoreArm(results: { id: string; ranked: Span[] }[], questions: EvalQuestion[]): ArmScore {
  const byId = new Map(results.map((r) => [r.id, r.ranked]));
  const ranks: Record<string, number | null> = {};
  for (const q of questions) ranks[q.id] = firstRelevantRank(byId.get(q.id) ?? [], q.pages);
  const rs = Object.values(ranks);
  const n = questions.length || 1;
  const within = (k: number) => rs.filter((r) => r !== null && r <= k).length / n;
  return { recall1: within(1), recall5: within(5), recall10: within(10), mrr: rs.reduce<number>((a, r) => a + (r ? 1 / r : 0), 0) / n, ranks };
}
