// The walkthrough's run: the learner's real design (here a drawn reference) against the real
// simulator, then a sweep over load multipliers to find where it first breaks. Pure and async so the
// page can feed it the worker client and tests can feed it the engine directly. Nothing is stored and
// no model is called.
import type { DesignGraph, SimResult, TestCase } from "@/src/contracts";

export type Analyse = (graph: DesignGraph, tc: TestCase) => Promise<SimResult>;
export type Simulate = (graph: DesignGraph, tc: TestCase, maxRequests: number) => Promise<SimResult>;

// The same request budget the slice pages use for a run (src/slices/sweep.ts DUEL_REQUESTS).
export const TOUR_REQUESTS = 5000;
export const MAX_MULTIPLIER = 20;

export const scaleLoad = (tc: TestCase, x: number): TestCase => ({ ...tc, load: { ...tc.load, rps: tc.load.rps * x } });
export const passes = (r: SimResult) => r.invariants.every((i) => i.pass);
export const busiest = (r: SimResult): { id: string; utilisation: number } | null =>
  (r.nodes ?? []).reduce<{ id: string; utilisation: number } | null>((w, n) => (!w || n.utilisation > w.utilisation ? { id: n.id, utilisation: n.utilisation } : w), null);

export type Breaking = { at: number; first: string; utilisation: number } | { at: null };
export type Point = { x: number; p99Ms: number; pass: boolean };

export const p99Of = (r: SimResult) => Math.max(0, ...Object.values(r.ops).map((o) => o.p99Ms));

// Bisection over ×1 to ×20 on the steady-state model: the first whole multiplier where a check fails.
// The sweep is monotone in practice (more load never helps), which is what makes bisection sound.
export async function findBreak(graph: DesignGraph, tc: TestCase, analyse: Analyse): Promise<{ breaking: Breaking; points: Point[] }> {
  const points = new Map<number, Point>();
  const at = async (x: number) => {
    const r = await analyse(graph, scaleLoad(tc, x));
    points.set(x, { x, p99Ms: p99Of(r), pass: passes(r) });
    return r;
  };
  const sorted = () => [...points.values()].sort((a, b) => a.x - b.x);
  const top = await at(MAX_MULTIPLIER);
  if (passes(top)) return { breaking: { at: null }, points: sorted() };
  let lo = 1; // known good, or already failing at ×1 (reported as ×1)
  let hi = MAX_MULTIPLIER;
  let failing = top;
  const first = await at(1);
  if (!passes(first)) return { breaking: { at: 1, first: busiest(first)?.id ?? "", utilisation: busiest(first)?.utilisation ?? 0 }, points: sorted() };
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    const r = await at(mid);
    if (passes(r)) lo = mid;
    else {
      hi = mid;
      failing = r;
    }
  }
  const b = busiest(failing);
  return { breaking: { at: hi, first: b?.id ?? "", utilisation: b?.utilisation ?? 0 }, points: sorted() };
}

// The call the tour shows, locked before the run: a near miss on purpose, so the verdict has both a
// hit (the box that fails first) and a gap to read (one step high).
export type Call = { at: number; first: string };
export type Verdict = { breakingExact: boolean; gap: number; firstRight: boolean; line: string };

export function judge(call: Call, actual: Breaking): Verdict | null {
  if (actual.at === null) return null;
  const gap = call.at - actual.at;
  const breakingExact = gap === 0;
  const firstRight = call.first === actual.first;
  const off = Math.abs(gap);
  const how = breakingExact ? "on the mark" : `${off} step${off === 1 ? "" : "s"} ${gap > 0 ? "high" : "low"}`;
  return { breakingExact, gap, firstRight, line: `${firstRight ? "First to fail: right." : "First to fail: wrong box."} Breaking point: ${how}.` };
}
