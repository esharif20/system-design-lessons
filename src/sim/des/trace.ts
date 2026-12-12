// Request traces (GH-114): the boxes a few sampled requests went through, with the time each took.
// A request is recorded as a tree of calls. Calls made in parallel overlap, so the hops reported are
// the ones the request was waiting for, the slowest call of each group; those add up to its total.
import { round } from "../metrics";

export type Span = {
  nodeId: string;
  edgeId: string;
  order: number; // the caller's order group this call ran in
  travelMs: number; // the network there and back, and a CDN miss's trip to the origin
  waitMs: number;
  workMs: number;
  doneMs: number;
  cache?: "hit" | "miss";
  children: Span[];
};

export type Hop = {
  nodeId: string;
  edgeId: string;
  waitMs: number; // in the box's queue, before a worker was free
  workMs: number; // being served
  travelMs: number;
  cache?: "hit" | "miss";
  alongside: number; // other calls made at the same moment that finished no later, so cost nothing extra
};

export type RequestTrace = { kind: "fast" | "median" | "p99"; op: string; totalMs: number; hops: Hop[] };

type Kept = { ms: number; root: Span };

const SAMPLES = 1000; // recorded per operation: enough that one lands near the p99

export const newSpan = (e: { to: string; id: string; order: number; rttMs: number }): Span => ({ nodeId: e.to, edgeId: e.id, order: e.order, travelMs: e.rttMs, waitMs: 0, workMs: 0, doneMs: 0, children: [] });

export function criticalPath(root: Span): Hop[] {
  const hops: Hop[] = [];
  const walk = (s: Span) => {
    for (const order of [...new Set(s.children.map((c) => c.order))].sort((a, b) => a - b)) {
      const group = s.children.filter((c) => c.order === order);
      const last = group.reduce((a, b) => (b.doneMs > a.doneMs ? b : a));
      hops.push({
        nodeId: last.nodeId,
        edgeId: last.edgeId,
        waitMs: round(last.waitMs),
        workMs: round(last.workMs),
        travelMs: round(last.travelMs),
        ...(last.cache ? { cache: last.cache } : {}),
        alongside: group.length - 1,
      });
      walk(last);
    }
  };
  walk(root);
  return hops;
}

// `expected`: requests expected per operation, which sets how many to skip between samples.
export function newTracer(expected: number[]) {
  const stride = expected.map((n) => Math.max(1, Math.ceil(n / SAMPLES)));
  const seen = expected.map(() => 0);
  const kept = expected.map(() => [] as Kept[]);
  return {
    sample: (op: number): Span | undefined => (seen[op]++ % stride[op] === 0 ? newSpan({ to: "", id: "", order: 0, rttMs: 0 }) : undefined),
    keep: (op: number, ms: number, root: Span) => void kept[op].push({ ms, root }),
    // Three requests of the operation with the slowest p99, the one a design is judged on: those
    // whose totals are nearest its 5th percentile, median and p99. `unserved`: operations that
    // reached nothing able to answer them, so have no path worth following.
    pick: (unserved: readonly string[], ops: { name: string; fastMs: number; medianMs: number; p99Ms: number }[]): RequestTrace[] => {
      let op = -1;
      ops.forEach((o, i) => {
        if (kept[i].length && !unserved.includes(o.name) && (op < 0 || o.p99Ms > ops[op].p99Ms)) op = i;
      });
      if (op < 0) return [];
      const left = [...kept[op]];
      const targets = [["p99", ops[op].p99Ms], ["median", ops[op].medianMs], ["fast", ops[op].fastMs]] as const;
      const out: RequestTrace[] = [];
      for (const [kind, ms] of targets) {
        if (!left.length) break;
        const at = left.reduce((best, k, i) => (Math.abs(k.ms - ms) < Math.abs(left[best].ms - ms) ? i : best), 0);
        const [k] = left.splice(at, 1);
        out.push({ kind, op: ops[op].name, totalMs: round(k.ms), hops: criticalPath(k.root) });
      }
      return out.reverse();
    },
  };
}
