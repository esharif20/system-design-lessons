// What happens during a test, as stretches of time in which nothing changes: cut where a burst, a step of
// the schedule or a failure starts or ends, with ramps in four. Run for real walks requests through each.
import type { DesignGraph, TestCase } from "@/src/contracts";
import { buildTimeline, ratesAt } from "@/src/sim/des/schedule";
import { failureTargets } from "@/src/sim/failures";
import type { DesignFault } from "./run";

// A fault the learner picks lands this far into the test, as in the Break it replay (src/scenario/breakScene.ts).
export const FAULT_AT = 0.15;
const RAMP = 4;

export type Phase = {
  from: number; // seconds on the test's clock
  to: number;
  rates: number[]; // requests a second, by operation
  rps: number;
  down: string[]; // boxes wholly down
  dead: Record<string, number>; // instances down, of boxes with some left
  slow: Record<string, number>; // how many times slower a box works
};
export const changed = (p: Phase) => p.down.length > 0 || Object.keys(p.dead).length > 0 || Object.keys(p.slow).length > 0;

// The test to play: its own, or with a fault the learner picked, its steady load and that fault alone, so
// there is one thing to watch.
export function played(tc: TestCase, fault: DesignFault | undefined): TestCase {
  if (!fault) return tc;
  const load = { ...tc.load, burst: undefined };
  const atS = Math.round(load.durationS * FAULT_AT * 100) / 100;
  const durationS = Math.max(0.01, load.durationS - atS);
  const steady: TestCase = { ...tc, id: `${tc.id}+real`, schedule: undefined, failures: [], load };
  if (fault.kind === "spike") return { ...steady, load: { ...load, burst: { atS, durationS, multiplier: fault.multiplier ?? 10 } } };
  if (fault.kind === "slow") return { ...steady, failures: [{ nodeId: fault.nodeId, atS, durationS, kind: "slow", factor: fault.factor ?? 10 }] };
  return { ...steady, failures: [{ nodeId: fault.nodeId, atS, durationS, kind: "down", ...(fault.instances ? { instances: fault.instances } : {}) }] };
}

// `spare`: how many instances a box has that can fail one by one, or 1 where it fails as a whole.
export function phasesOf(graph: DesignGraph, tc: TestCase, spare: (id: string) => number): Phase[] {
  const end = tc.load.durationS;
  const cuts = tc.failures.flatMap((f) => [f.atS, f.atS + f.durationS]).filter((t) => t > 0 && t < end);
  const out: Phase[] = [];
  for (const piece of buildTimeline(tc, 1).pieces) {
    const [from, to] = [piece.from / 1000, piece.to / 1000];
    const ramps = piece.a.some((a, i) => Math.abs(a - piece.b[i]) > 1e-9);
    const steps = ramps ? Array.from({ length: RAMP - 1 }, (_, i) => from + ((to - from) * (i + 1)) / RAMP) : [];
    const at = [...new Set([from, to, ...steps, ...cuts.filter((t) => t > from && t < to)])].sort((a, b) => a - b);
    for (let i = 0; i + 1 < at.length; i++) {
      const mid = (at[i] + at[i + 1]) / 2;
      const rates = ratesAt(piece, mid * 1000).map((r) => r * 1000);
      const p: Phase = { from: at[i], to: at[i + 1], rates, rps: rates.reduce((a, b) => a + b, 0), down: [], dead: {}, slow: {} };
      for (const f of tc.failures) {
        if (mid < f.atS || mid >= f.atS + f.durationS) continue;
        for (const id of failureTargets(graph, f)) {
          if (f.kind === "slow") p.slow[id] = (p.slow[id] ?? 1) * (f.factor ?? 2);
          else if (f.instances !== undefined && f.instances < spare(id)) p.dead[id] = Math.max(p.dead[id] ?? 0, f.instances);
          else if (!p.down.includes(id)) p.down.push(id);
        }
      }
      out.push(p);
    }
  }
  return out;
}

// The stretches worth comparing: the start, the main event (the first failure, else the most traffic), and
// the end where the event is over by then. A steady test is all `during`.
export type Moments = { before?: number; during: number; after?: number };
export function momentsOf(phases: Phase[]): Moments {
  const hit = phases.findIndex(changed);
  const during = hit >= 0 ? hit : phases.reduce((best, p, i) => (p.rps > phases[best].rps * 1.001 ? i : best), 0);
  const last = phases.length - 1;
  const over = last > during && !changed(phases[last]) && (hit >= 0 || phases[last].rps < phases[during].rps * 0.999);
  return { ...(during > 0 ? { before: 0 } : {}), during, ...(over ? { after: last } : {}) };
}
export const phaseAt = (phases: Phase[], s: number): number => {
  const i = phases.findIndex((p) => s < p.to);
  return i < 0 ? phases.length - 1 : i;
};
