// The hero's mini simulation. Numbers come from the real engine (src/sim); the dots replay a finished
// DES run by drawing latencies from its histogram, because the engine returns results, not a trace.
import type { DesignGraph, Histogram, SimResult, TestCase } from "@/src/contracts";
import { analyse, mulberry32, simulate } from "@/src/sim";

// client -> load balancer -> app (4 workers, 12 ms) -> database (one worker, 6 ms).
// The database tips over first: capacity 1000 / 6 = 166 requests per second.
export const MINI_GRAPH: DesignGraph = {
  version: 1,
  nodes: [
    { id: "client", type: "client", profile: "browser", label: "Client", params: {} },
    { id: "lb", type: "load_balancer", profile: "generic", label: "Load balancer", params: {} },
    { id: "app", type: "app_server", profile: "generic", label: "App", params: { instances: 1, concurrency: 4, serviceMs: 12 } },
    { id: "db", type: "database", profile: "generic", label: "Database", params: { serviceMs: 6 } },
  ],
  edges: [
    { id: "e1", from: "client", to: "lb", protocol: "http1_json", fanout: 1, order: 0, async: false },
    { id: "e2", from: "lb", to: "app", protocol: "http1_json", fanout: 1, order: 0, async: false },
    { id: "e3", from: "app", to: "db", protocol: "http1_json", fanout: 1, order: 0, async: false },
  ],
};
export const MINI_NODE_IDS = MINI_GRAPH.nodes.map((n) => n.id);
export const RPS_RANGE = { min: 40, max: 240, start: 100 } as const;

export const miniCase = (rps: number): TestCase => ({
  id: "hero",
  label: "Hero",
  load: { rps, durationS: 20, warmupS: 2, operations: [{ name: "read", share: 1, kind: "read" }] },
  failures: [],
  invariants: [],
  seed: 1,
});

export type LiveStats = { p50Ms: number; p99Ms: number; util: Record<string, number>; saturated: boolean };

function statsOf(r: SimResult): LiveStats {
  const op = r.ops.read;
  return {
    p50Ms: op.p50Ms,
    p99Ms: op.p99Ms,
    util: Object.fromEntries(r.nodes.map((n) => [n.id, n.utilisation])),
    saturated: r.nodes.some((n) => n.utilisation >= 1),
  };
}

// Instant, closed-form numbers for the ticking p99 and the utilisation bars.
export const liveStats = (rps: number): LiveStats => statsOf(analyse(MINI_GRAPH, miniCase(rps)));

// Draw n latencies (ms) from a histogram: pick a bin by its count, then a point inside it.
export function sampleLatencies(h: Histogram, n: number, seed: number): number[] {
  const rng = mulberry32(seed);
  const total = h.counts.reduce((a, b) => a + b, 0);
  const out: number[] = [];
  if (total === 0) return out;
  for (let i = 0; i < n; i++) {
    let pick = rng() * total;
    let bin = 0;
    while (bin < h.counts.length - 1 && pick >= h.counts[bin]) pick -= h.counts[bin++];
    const lo = h.binEdgesMs[bin];
    const hi = h.binEdgesMs[bin + 1] ?? lo;
    out.push(lo + rng() * (hi - lo));
  }
  return out;
}

export type Replay = { latenciesMs: number[]; p99Ms: number; stats: LiveStats };

// A finished run at this load, as a pool of latencies for the dots.
export function buildReplay(rps: number, seed = 1, n = 400): Replay {
  const r = simulate(MINI_GRAPH, miniCase(rps), { seed });
  return { latenciesMs: sampleLatencies(r.ops.read.histogram, n, seed), p99Ms: r.ops.read.p99Ms, stats: statsOf(r) };
}

// Screen time a request takes: 4 ms of screen per ms of latency, between 0.6 s and 6 s, so a slow
// request is visibly slow without leaving the dot on screen for a minute.
export const dotLifeMs = (latencyMs: number) => Math.min(6000, Math.max(600, latencyMs * 4));

// Position of a dot along the path, 0 (client) to 3 (database), t ms after it left. It moves to just
// before the database at a fixed pace, waits there for the rest of its life (the queue), then
// crosses in the last 120 ms. A long tail therefore reads as a pile-up in front of the database.
export function dotPosition(lifeMs: number, tMs: number): number {
  const travel = 360;
  const cross = 120;
  const queueAt = 2.7;
  if (tMs <= travel) return (tMs / travel) * queueAt;
  if (tMs < lifeMs - cross) return queueAt;
  return queueAt + Math.min(1, (tMs - (lifeMs - cross)) / cross) * (3 - queueAt);
}
