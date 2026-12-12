// Pure helpers for the run drawer, the reveal and the end screen.
import type { GradeResponse, Prediction, SimResult, TestCase } from "@/src/contracts";

export type Hist = { edges: number[]; counts: number[] };

// Equal-width bins over the data and the extra values (your design and the reference ticks), so
// every marker falls inside the chart.
export function histogram(values: readonly number[], bins = 14, extra: readonly number[] = []): Hist {
  const all = [...values, ...extra].filter(Number.isFinite);
  if (all.length === 0) return { edges: [0, 1], counts: [0] };
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  if (lo === hi) { lo -= 0.5; hi += 0.5; }
  const w = (hi - lo) / bins;
  const edges = Array.from({ length: bins + 1 }, (_, i) => lo + i * w);
  const counts = new Array<number>(bins).fill(0);
  for (const v of values) if (Number.isFinite(v)) counts[Math.min(bins - 1, Math.floor((v - lo) / w))]++;
  return { edges, counts };
}

export const median = (xs: readonly number[]) => {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// The slowest operation's p99 samples: the number a person is judged on.
export function worstP99(samples: Record<string, number[]> | undefined): { key: string; values: number[] } | null {
  if (!samples) return null;
  const keys = Object.keys(samples).filter((k) => k.endsWith(".p99Ms") && !k.startsWith("node.") && !k.startsWith("queueLagMs"));
  if (keys.length === 0) return null;
  const key = keys.reduce((a, b) => (median(samples[b]) > median(samples[a]) ? b : a));
  return { key, values: samples[key] };
}

export const opOf = (key: string) => key.replace(/\.p99Ms$/, "").replaceAll("_", " ");

export function ms(v: number): string {
  if (!Number.isFinite(v)) return "n/a";
  return v >= 1000 ? `${(v / 1000).toFixed(v >= 10_000 ? 0 : 1)} s` : `${Math.round(v)} ms`;
}

// Structure stars from the code grade: three parts of equal weight (estimates in band, invariants
// passed, facts that matter asked), 0 to 3 stars. A gold star is separate: it needs every
// check passed in every test case, and a p99 that beats the best reference's in most runs. The p99
// alone is not enough: requests that fail are quick.
export function structureStars(code: GradeResponse["code"], bestReferenceId?: string): { stars: 0 | 1 | 2 | 3; gold: boolean; parts: { label: string; got: number; of: number }[] } {
  const parts = [
    { label: "Estimates in range", got: code.estimates.filter((e) => e.pass).length, of: code.estimates.length },
    // A data-model scenario has no test cases: its code-checked requirements take their place (ADR 0009).
    code.model
      ? { label: "Requirements met, checked by code", got: code.model.requirements.filter((r) => r.by === "code" && r.pass).length, of: code.model.requirements.filter((r) => r.by === "code").length }
      : { label: "Test cases passed", got: code.invariantsPassed, of: code.invariantsTotal },
    { label: "Facts that matter asked", got: code.factsAsked, of: code.factsThatMatter },
  ];
  const share = parts.map((p) => (p.of === 0 ? 1 : Math.min(1, p.got / p.of)));
  const stars = Math.round((share.reduce((a, b) => a + b, 0) / share.length) * 3) as 0 | 1 | 2 | 3;
  const best = bestReferenceId ? code.references?.find((r) => r.id === bestReferenceId) : undefined;
  return { stars, gold: !!best && best.youBeatShare > 0.5 && code.invariantsPassed === code.invariantsTotal, parts };
}

export const pct = (share: number) => `${Math.round(share * 100)}%`;

// Whole-number grouping for display, e.g. 6,000.
export const grouped = (n: number) => Math.round(n).toLocaleString("en-GB");

// A rate as a percentage: at most two significant figures, "<0.1%" for a tiny non-zero rate.
export function ratePct(share: number): string {
  if (!Number.isFinite(share)) return "n/a";
  if (share === 0) return "0%";
  if (share * 100 < 0.1) return "<0.1%";
  return `${Number((share * 100).toPrecision(2))}%`;
}

// "Break it" (GH-57): the same design before and after a probe, in the numbers a person is judged on.
// Headline numbers are the medians across runs (SimResult.ops and nodes from a Monte Carlo run).
export type Side = { p99Ms: number; errorRate: number; busiest: { id: string; utilisation: number } | null };
export type ProbeReport = {
  before: Side;
  after: Side;
  flips: { id: string; label: string; now: boolean }[]; // checks whose pass changed; `now` is the new state
  line: string; // one sentence of what happened, built from the numbers
  down: string[]; // node ids the probe took down for part of the run
};

// `down`: nodes the probe took down. A down node is idle, not relieved, so it is never "busiest".
const side = (r: SimResult, down: readonly string[] = []): Side => {
  const ops = Object.values(r.ops);
  const top = r.nodes.filter((n) => !down.includes(n.id)).reduce<SimResult["nodes"][number] | null>((m, n) => (!m || n.utilisation > m.utilisation ? n : m), null);
  return {
    p99Ms: ops.length ? Math.max(...ops.map((o) => o.p99Ms)) : NaN,
    errorRate: ops.length ? Math.max(...ops.map((o) => o.errorRate)) : 0,
    busiest: top && { id: top.id, utilisation: top.utilisation },
  };
};

export function probeReport(before: SimResult, after: SimResult, labelOf: (nodeId: string) => string = (id) => id, down: readonly string[] = []): ProbeReport {
  const b = side(before);
  const a = side(after, down);
  const flips = after.invariants
    .map((i) => ({ i, was: before.invariants.find((x) => x.id === i.id) }))
    .filter(({ i, was }) => was && was.pass !== i.pass)
    .map(({ i }) => ({ id: i.id, label: i.label, now: i.pass }));
  // The node whose load moved most tells the story better than the busiest one, which is often
  // busiest both times.
  const was = new Map(before.nodes.map((n) => [n.id, n.utilisation]));
  const moved = after.nodes.filter((n) => !down.includes(n.id)).reduce<{ id: string; from: number; to: number } | null>((m, n) => {
    const from = was.get(n.id) ?? 0;
    return Math.abs(n.utilisation - from) > Math.abs((m?.to ?? 0) - (m?.from ?? 0)) ? { id: n.id, from, to: n.utilisation } : m;
  }, null);
  const parts: string[] = [];
  if (Math.abs(a.errorRate - b.errorRate) >= 0.005) parts.push(`the error rate ${a.errorRate > b.errorRate ? "rose" : "fell"} from ${ratePct(b.errorRate)} to ${ratePct(a.errorRate)}`);
  if (moved && Math.abs(moved.to - moved.from) >= 0.05) parts.push(`${labelOf(moved.id)} went from ${pct(moved.from)} to ${pct(moved.to)} busy`);
  const ratio = a.p99Ms / b.p99Ms;
  if (Number.isFinite(ratio)) parts.push(ratio > 1.1 ? `p99 rose from ${ms(b.p99Ms)} to ${ms(a.p99Ms)}` : ratio < 0.9 ? `p99 fell from ${ms(b.p99Ms)} to ${ms(a.p99Ms)}` : `p99 held near ${ms(a.p99Ms)}`);
  const joined = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0] ?? "nothing measurable changed";
  const names = [...new Set(down.map(labelOf))];
  const lead = names.length ? `With ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]} down, ${joined}` : joined;
  return { before: b, after: a, flips, down: [...down], line: `${lead[0].toUpperCase()}${lead.slice(1)}.` };
}

// "Predict, then run" (GH-58). The p99 guess is for the operation the test case judges on latency,
// else the one most requests make: the worst operation is not known until the run.
export function predictionOp(tc: TestCase): string {
  const judged = tc.invariants.find((i) => i.kind === "p99_below" && i.op);
  if (judged && judged.kind === "p99_below" && judged.op) return judged.op;
  return [...tc.load.operations].sort((a, b) => b.share - a.share)[0].name;
}

// The slider runs on a log scale from 1 ms to 10 s: 0..1 maps to 10^0..10^4 ms.
export const sliderToMs = (t: number) => Math.round(10 ** (Math.min(1, Math.max(0, t)) * 4) * 10) / 10;
export const msToSlider = (v: number) => Math.min(1, Math.max(0, Math.log10(Math.max(1, v)) / 4));

export function actualOf(r: SimResult, op: string, down: readonly string[] = []): NonNullable<Prediction["actual"]> {
  const up = r.nodes.filter((n) => !down.includes(n.id));
  const top = up.reduce((m, n) => (n.utilisation > m.utilisation ? n : m), up[0]);
  const o = r.ops[op] ?? Object.values(r.ops).reduce((m, x) => (x.p99Ms > m.p99Ms ? x : m));
  return { nodeId: top?.id ?? "", p99Ms: o.p99Ms };
}

// A miss worth asking about: the wrong node, or a p99 more than three times out either way.
export function bigMiss(p: Prediction): boolean {
  if (p.skipped || !p.guess || !p.actual) return false;
  const ratio = p.actual.p99Ms / p.guess.p99Ms;
  return p.guess.nodeId !== p.actual.nodeId || ratio > 3 || ratio < 1 / 3;
}

// Kept in the browser like the board itself. `why` is the learner's own words and never leaves it.
export type LocalPrediction = Prediction & { why?: string };
export const PREDICTIONS_KEPT = 40;
export const predictionsKey = (scenarioId: string) => `sdm:predictions:${scenarioId}`;

export function loadPredictions(store: Pick<Storage, "getItem">, scenarioId: string): LocalPrediction[] {
  try {
    const v = JSON.parse(store.getItem(predictionsKey(scenarioId)) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

// Adds or replaces (same `at`) one prediction, keeping the newest PREDICTIONS_KEPT.
export function savePrediction(store: Pick<Storage, "getItem" | "setItem">, scenarioId: string, p: LocalPrediction): LocalPrediction[] {
  const all = [...loadPredictions(store, scenarioId).filter((x) => x.at !== p.at), p].slice(-PREDICTIONS_KEPT);
  try {
    store.setItem(predictionsKey(scenarioId), JSON.stringify(all));
  } catch {
    // A full or blocked store only loses the guesses.
  }
  return all;
}

// What goes with the submitted design: numbers and node ids, never `why`.
export const submittablePredictions = (all: LocalPrediction[]): Prediction[] =>
  all.slice(-PREDICTIONS_KEPT).map(({ why: _why, ...p }) => p); // eslint-disable-line @typescript-eslint/no-unused-vars

// Asked once per design: again only when the board has changed since the last plain-run guess.
export const askedFor = (all: LocalPrediction[], hash: string) => all.some((p) => p.graphHash === hash && !p.probeId);
