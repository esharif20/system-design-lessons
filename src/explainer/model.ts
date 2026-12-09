// Numbers behind the three diagrams. Every figure comes from src/sim (analyse or simulate) so the
// explainer agrees with the scenarios. Pure functions: the diagrams call them with slider values.
import type { DesignGraph, GraphEdge, Histogram, SimResult, TestCase } from "@/src/contracts";
import { analyse, simulate } from "@/src/sim";

const edge = (id: string, from: string, to: string, extra: Partial<GraphEdge> = {}): GraphEdge => ({
  id, from, to, protocol: "http1_json", fanout: 1, order: 0, async: false, ...extra,
});
const node = (id: string, type: DesignGraph["nodes"][number]["type"], profile: string, params: Record<string, number> = {}, label?: string) => ({
  id, type, profile, params, label: label ?? id,
});

const caseOf = (id: string, rps: number, ops: { name: string; share: number; kind: "read" | "write" }[], extra: Partial<TestCase> = {}, durationS = 20): TestCase => ({
  id, label: id, load: { rps, durationS, warmupS: 2, operations: ops }, failures: [], invariants: [], seed: 1, ...extra,
});

// ---- 1. Load parameters: requests per second and the read/write mix ----------------------------

export const LOAD_GRAPH: DesignGraph = {
  version: 1,
  nodes: [
    node("client", "client", "browser", {}, "Clients"),
    node("app", "app_server", "generic", { instances: 8, concurrency: 4, serviceMs: 2 }, "App servers"),
    node("db", "database", "generic", { concurrency: 8, serviceMs: 1 }, "Database"),
  ],
  edges: [edge("e1", "client", "app"), edge("e2", "app", "db")],
};
export const LOAD_RANGE = { rps: { min: 1000, max: 12000, step: 250 }, readShare: { min: 0.5, max: 0.99, step: 0.01 } } as const;

export type LoadNumbers = { readsPerSecond: number; postsPerSecond: number; util: Record<string, number>; p99Ms: number; saturated: boolean };

export function loadNumbers(rps: number, readShare: number): LoadNumbers {
  const r = analyse(LOAD_GRAPH, caseOf("load", rps, [
    { name: "read", share: readShare, kind: "read" },
    { name: "post", share: 1 - readShare, kind: "write" },
  ]));
  return {
    readsPerSecond: rps * readShare,
    postsPerSecond: rps * (1 - readShare),
    util: Object.fromEntries(r.nodes.map((n) => [n.id, n.utilisation])),
    p99Ms: Math.max(...Object.values(r.ops).map((o) => o.p99Ms)),
    saturated: r.nodes.some((n) => n.utilisation >= 1),
  };
}

// ---- 2. Fan-out: write time, read time, and the hybrid ------------------------------------------

export const CELEBRITY_POSTS_PER_SECOND = 5; // one very large account posting about every 200 ms
export type FanoutDesign = "write" | "read" | "hybrid";
export type FanoutInput = { readsPerSecond: number; postsPerSecond: number; averageFollowers: number; celebrityAudience: number; celebrityPostsPerSecond?: number };

const cache = node("cache", "cache", "generic", { instances: 64, serviceMs: 0.05, hitRate: 1 }, "Timeline caches");
const store = node("db", "database", "generic", { shards: 32, concurrency: 16, serviceMs: 1 }, "Post store");
const baseNodes = [node("client", "client", "browser", {}, "Clients"), node("app", "app_server", "generic", { instances: 128, concurrency: 4, serviceMs: 1 }, "App servers")];

export function fanoutGraph(design: FanoutDesign, f: Pick<FanoutInput, "averageFollowers" | "celebrityAudience">): DesignGraph {
  const e1 = edge("e1", "client", "app");
  // Every post lands once in the post store; the book's Figure 1-3 keeps that "all tweets" store and
  // adds timeline caches beside it, so fan-out on write and hybrid both write to it.
  if (design === "write") {
    return { version: 1, nodes: [...baseNodes, cache, store], edges: [e1,
      edge("w0", "app", "db", { ops: ["post", "celebrity post"] }),
      edge("w1", "app", "cache", { ops: ["post"], fanout: f.averageFollowers }),
      edge("w2", "app", "cache", { ops: ["celebrity post"], fanout: Math.max(1, f.celebrityAudience) }),
      edge("w3", "app", "cache", { ops: ["read"] })] };
  }
  if (design === "read") {
    return { version: 1, nodes: [...baseNodes, store], edges: [e1,
      edge("r1", "app", "db", { ops: ["post", "celebrity post"] }),
      edge("r2", "app", "db", { ops: ["read"], fanout: f.averageFollowers })] };
  }
  return { version: 1, nodes: [...baseNodes, cache, store], edges: [e1,
    edge("h1", "app", "cache", { ops: ["post"], fanout: f.averageFollowers }),
    edge("h2", "app", "cache", { ops: ["read"] }),
    edge("h3", "app", "db", { ops: ["post", "celebrity post"] }),
    edge("h4", "app", "db", { ops: ["read"] })] };
}

export type FanoutNumbers = { design: FanoutDesign; opsPerSecond: number; util: number; overloaded: boolean };

export type FanoutScene = {
  design: FanoutDesign;
  nodes: Record<string, { util: number; rps: number }>; // every node of fanoutGraph(design), as analyse() reports it
  readP99Ms: number; // the engine's p99 for a timeline read; meaningless once overloaded (the queue never drains)
  opsPerSecond: number; // operations on the stores timelines are read from (caches, post store, or both)
  util: number; // the busiest store
  overloaded: boolean;
};

// One analyse() run of a fan-out design. The scene's chips, pills and flags all read from this.
export function fanoutScene(design: FanoutDesign, f: FanoutInput): FanoutScene {
  const celeb = f.celebrityPostsPerSecond ?? CELEBRITY_POSTS_PER_SECOND;
  const total = f.readsPerSecond + f.postsPerSecond + celeb;
  const r = analyse(fanoutGraph(design, f), caseOf("fanout", total, [
    { name: "read", share: f.readsPerSecond / total, kind: "read" },
    { name: "post", share: f.postsPerSecond / total, kind: "write" },
    { name: "celebrity post", share: celeb / total, kind: "write" },
  ]));
  const stores = r.nodes.filter((x) => x.id === "cache" || x.id === "db");
  const util = Math.max(...stores.map((x) => x.utilisation));
  // On write the post store only takes one insert per post, so the ops the scene shows are the caches'.
  const timelineStores = design === "write" ? stores.filter((x) => x.id === "cache") : stores;
  return {
    design,
    nodes: Object.fromEntries(r.nodes.map((x) => [x.id, { util: x.utilisation, rps: x.throughputRps }])),
    readP99Ms: r.ops.read.p99Ms,
    opsPerSecond: timelineStores.reduce((t, x) => t + x.throughputRps, 0),
    util,
    overloaded: util >= 1,
  };
}

// Operations per second on the stores this design reads timelines from (timeline caches, post store, or
// both), as the engine counts them, and how busy the busiest store is.
export function fanoutNumbers(design: FanoutDesign, f: FanoutInput): FanoutNumbers {
  const s = fanoutScene(design, f);
  return { design, opsPerSecond: s.opsPerSecond, util: s.util, overloaded: s.overloaded };
}

// Store lookups one timeline read makes. Input arithmetic, not a simulator output: merging at read
// time asks the store once per followed account; a precomputed timeline is one lookup.
export const lookupsPerRead = (design: FanoutDesign, f: Pick<FanoutInput, "averageFollowers">): number =>
  design === "read" ? f.averageFollowers : 1;

// Timeline cache writes per second when every ordinary post fans out: the engine's cache throughput
// minus the reads that also hit it (celebrity posts excluded: set celebrityPostsPerSecond to 0).
export function cacheWritesPerSecond(f: Omit<FanoutInput, "celebrityAudience">): number {
  const s = fanoutScene("write", { ...f, celebrityAudience: 1, celebrityPostsPerSecond: 0.000001 });
  return Math.round(s.nodes.cache.rps - f.readsPerSecond); // the post store's one write per post is not counted
}

// ---- 3. Percentiles: a finished run, replayed into a histogram ------------------------------------

export const PCT_GRAPH: DesignGraph = {
  version: 1,
  nodes: [
    node("client", "client", "browser", {}, "Client"),
    node("app", "app_server", "generic", { instances: 1, concurrency: 8, serviceMs: 20 }, "App"),
    node("backend", "database", "generic", { concurrency: 8, serviceMs: 60 }, "Backend"),
  ],
  edges: [edge("p1", "client", "app"), edge("p2", "app", "backend")],
};
const PCT_RPS = 60;

// One slow backend call in about thirty: the backend runs 12 times slower for 3% of the window.
export function percentilesRun(slowCall: boolean, seed = 1): SimResult {
  const tc = caseOf("pct", PCT_RPS, [{ name: "read", share: 1, kind: "read" }], {
    failures: slowCall ? [{ nodeId: "backend", atS: 6, durationS: 0.4, kind: "slow", factor: 4 }] : [],
  }, 20);
  return simulate(PCT_GRAPH, tc, { seed });
}

export type Markers = { meanMs: number; p50Ms: number; p95Ms: number; p99Ms: number };
export const markersOf = (r: SimResult): Markers => ({ meanMs: r.ops.read.meanMs, p50Ms: r.ops.read.p50Ms, p95Ms: r.ops.read.p95Ms, p99Ms: r.ops.read.p99Ms });

// Counts of a histogram as the replay reveals them: bins fill left to right as t goes 0 -> 1.
export function revealed(h: Histogram, t: number): number[] {
  const total = h.counts.reduce((a, b) => a + b, 0);
  let budget = total * Math.min(1, Math.max(0, t));
  return h.counts.map((c) => {
    const take = Math.min(c, budget);
    budget -= take;
    return take;
  });
}

// Nearest-rank percentile of recorded response times (our example list in diagrams.json, shaped like
// the book's Figure 1-4, which gives no values).
export function percentile(values: number[], p: number): number {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}

// ---- 4. Tail latency amplification ----------------------------------------------------------------

export const chanceAtLeastOneSlow = (slowShare: number, calls: number) => 1 - (1 - slowShare) ** calls;

// ---- 5. Coping with growth: scale up or scale out the database -----------------------------------

export type GrowthChoice = "none" | "up" | "out";

// The load diagram's database at a load that overloads it. Scaling up makes the one machine twice as
// fast (service time halves); scaling out adds a second shard that shares the load.
export function growthNumbers(choice: GrowthChoice, rps = 9000, readShare = 0.97) {
  const db = LOAD_GRAPH.nodes.find((n) => n.id === "db")!;
  const params = choice === "up" ? { ...db.params, serviceMs: db.params.serviceMs / 2 } : choice === "out" ? { ...db.params, shards: 2 } : db.params;
  const graph: DesignGraph = { ...LOAD_GRAPH, nodes: LOAD_GRAPH.nodes.map((n) => (n.id === "db" ? { ...n, params } : n)) };
  const r = analyse(graph, caseOf("growth", rps, [{ name: "read", share: readShare, kind: "read" }, { name: "post", share: 1 - readShare, kind: "write" }]));
  return { util: r.nodes.find((n) => n.id === "db")!.utilisation, p99Ms: Math.max(...Object.values(r.ops).map((o) => o.p99Ms)), costUsd: r.monthlyCostUsd };
}
