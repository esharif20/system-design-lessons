// Points for the approach race: a design's worst p99 and monthly cost on one run, and where they sit
// on a plot with p99 on a log scale (latencies span milliseconds to seconds) and cost on a linear one.
import type { SimResult } from "@/src/contracts";

export type RacePoint = { id: string; label: string; p99Ms: number; costUsd: number; passed: boolean; mine?: boolean };

export function racePoint(id: string, label: string, r: SimResult, mine = false): RacePoint {
  const p99s = Object.values(r.ops).map((o) => o.p99Ms).filter(Number.isFinite);
  return { id, label, p99Ms: p99s.length ? Math.max(...p99s) : Number.POSITIVE_INFINITY, costUsd: r.monthlyCostUsd, passed: r.invariants.every((i) => i.pass), ...(mine ? { mine } : {}) };
}

export type Placed = RacePoint & { x: number; y: number };

// x and y in 0..1 of the plot area (y up). With no cost anywhere every point sits on the baseline.
export function place(points: readonly RacePoint[], limitMs?: number): { placed: Placed[]; lo: number; hi: number; maxCost: number; limitX?: number } {
  const finite = points.filter((p) => Number.isFinite(p.p99Ms) && p.p99Ms > 0);
  const all = [...finite.map((p) => p.p99Ms), ...(limitMs ? [limitMs] : [])];
  const lo = all.length ? Math.log10(Math.min(...all)) - 0.15 : 0;
  const hi = all.length ? Math.log10(Math.max(...all)) + 0.15 : 1;
  const span = Math.max(hi - lo, 0.3);
  const maxCost = Math.max(0, ...points.map((p) => p.costUsd));
  const xOf = (ms: number) => (Number.isFinite(ms) && ms > 0 ? (Math.log10(ms) - lo) / span : 1);
  return {
    placed: points.map((p) => ({ ...p, x: Math.min(1, Math.max(0, xOf(p.p99Ms))), y: maxCost > 0 ? p.costUsd / maxCost : 0 })),
    lo, hi: lo + span, maxCost,
    ...(limitMs ? { limitX: xOf(limitMs) } : {}),
  };
}
