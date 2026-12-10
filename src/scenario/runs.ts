// Pure helpers for the run drawer, the reveal and the end screen.
import type { GradeResponse } from "@/src/contracts";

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
// passed, facts that matter asked), 0 to 3 stars. A gold star is separate: it needs a
// reference comparison and beating the best reference in most runs.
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
  return { stars, gold: !!best && best.youBeatShare > 0.5, parts };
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
