// GH-97: A beside B on the same seed, and a sweep over the flip fact's number to the flip point.
// Runs go through `run`, so the page uses the sim worker and tests call the simulator directly.
// None of this touches the grade or the attempt record: it is practice on the learner's own board.
import type { DesignGraph, Pair, SimResult, TestCase } from "@/src/contracts";
import { applyPatch, opRate, scaleOp, type Patched } from "./patch";

export type Run = (graph: DesignGraph, tc: TestCase, maxRequests: number) => Promise<SimResult>;
export type Analyse = (graph: DesignGraph, tc: TestCase) => Promise<SimResult>;
// A and B side by side run in the event simulator on the cases' own seeds. The sweep uses the
// steady-state model instead: a short simulated window at each rate ends before a queue has time to
// build, so it would put the flip far past the point where a box really saturates.
export type Runners = { simulate: Run; analyse: Analyse };
export type Side = { met: number; total: number; costUsd: number; p99Ms: number; over?: Record<string, number> };
export type Winner = "a" | "b" | "tie";
export type CaseFace = { caseId: string; label: string; a: Side; b: Side; winner: Winner };
export type SweepPoint = { x: number; a: Side; b: Side; winner: Winner };
export type Flip = { winner: "b" | "a"; above: number } | null; // "B wins above N" (or A, when the sweep runs the other way)
export type Duel = { cases: CaseFace[]; winner: Winner; sweep?: { unit: string; points: SweepPoint[]; flip: Flip; now: number } };

// The same request budget as the pass mark for the side-by-side.
export const DUEL_REQUESTS = 5000;

export function side(r: SimResult): Side {
  return {
    met: r.invariants.filter((i) => i.pass).length,
    total: r.invariants.length,
    costUsd: r.monthlyCostUsd,
    over: Object.fromEntries((r.nodes ?? []).filter((n) => n.utilisation > 1).map((n) => [n.id, n.utilisation])),
    p99Ms: Math.max(0, ...Object.values(r.ops).map((o) => o.p99Ms)),
  };
}
// More checks met wins. Level on checks, the cheaper one wins only if both hold: price does not pick
// between two designs that both fail. Within 2% on cost is level too.
export function winner(a: Side, b: Side): Winner {
  if (a.met !== b.met) return a.met > b.met ? "a" : "b";
  if (a.met < a.total) return "tie";
  const gap = Math.abs(a.costUsd - b.costUsd) / Math.max(1, a.costUsd, b.costUsd);
  if (gap < 0.02) return "tie";
  return a.costUsd < b.costUsd ? "a" : "b";
}
const overall = (ws: Winner[]): Winner => {
  const a = ws.filter((w) => w === "a").length;
  const b = ws.filter((w) => w === "b").length;
  return a === b ? "tie" : a > b ? "a" : "b";
};

// Why neither side held: the busiest box that is past its capacity under A and under B alike, in a
// case both fail. B never had a chance to show against it.
export function sharedBottleneck(cases: readonly CaseFace[]): { nodeId: string; utilisation: number } | null {
  let worst: { nodeId: string; utilisation: number } | null = null;
  for (const { a, b } of cases) {
    if (a.met === a.total || b.met === b.total) continue;
    for (const [nodeId, u] of Object.entries(b.over ?? {})) {
      if (a.over?.[nodeId] !== undefined && u > (worst?.utilisation ?? 0)) worst = { nodeId, utilisation: u };
    }
  }
  return worst;
}
// The rate a case runs at, as a person would say it: 9,960 is "10,000".
export const roundRate = (n: number) => Math.round(n / 100) * 100;

// Evenly spaced points, rounded to something a person would say.
export function points(from: number, to: number, steps: number): number[] {
  return Array.from({ length: steps }, (_, i) => Number((from + ((to - from) * i) / (steps - 1)).toPrecision(2)));
}

// Where the winner changes for good: the last point before the final run of B (or A) wins, refined
// by one run at the midpoint. Null when one side wins (or ties) everywhere.
export async function flipPoint(pts: SweepPoint[], at: (x: number) => Promise<Winner>): Promise<Flip> {
  const last = pts.at(-1)?.winner;
  if (!last || last === "tie") return null;
  let i = pts.length - 1;
  while (i > 0 && pts[i - 1].winner === last) i--;
  if (i === 0) return null;
  const lo = pts[i - 1].x;
  const hi = pts[i].x;
  const mid = Number(((lo + hi) / 2).toPrecision(2));
  return { winner: last, above: (await at(mid)) === last ? lo : mid };
}

export async function duel(graph: DesignGraph, pair: Pair, cases: readonly TestCase[], { simulate: run, analyse }: Runners): Promise<{ patched: Patched; duel?: Duel }> {
  const patched = applyPatch(graph, pair.patch, cases);
  if (!patched.ok) return { patched };
  const faces: CaseFace[] = [];
  for (const [i, tc] of cases.entries()) {
    const a = side(await run(graph, tc, DUEL_REQUESTS));
    const b = side(await run(patched.graph, patched.cases[i], DUEL_REQUESTS));
    faces.push({ caseId: tc.id, label: tc.label, a, b, winner: winner(a, b) });
  }
  const out: Duel = { cases: faces, winner: overall(faces.map((f) => f.winner)) };
  if (pair.sweep) {
    const sw = pair.sweep;
    // The steady case carries the sweep: no schedule, no failure, so only the rate moves.
    const base = cases.find((tc) => !tc.schedule && tc.failures.length === 0) ?? cases[0];
    const now = opRate(base, sw.op);
    const at = (x: number) => scaleOp(base, sw.op, x / now);
    const pointAt = async (x: number): Promise<SweepPoint> => {
      const p = applyPatch(graph, pair.patch, [at(x)]);
      if (!p.ok) throw new Error(p.why);
      const a = side(await analyse(graph, at(x)));
      const b = side(await analyse(p.graph, p.cases[0]));
      return { x, a, b, winner: winner(a, b) };
    };
    const pts: SweepPoint[] = [];
    for (const x of points(sw.from, sw.to, sw.steps)) pts.push(await pointAt(x));
    out.sweep = { unit: sw.unit, points: pts, flip: await flipPoint(pts, async (x) => (await pointAt(x)).winner), now: roundRate(now) };
  }
  return { patched, duel: out };
}
