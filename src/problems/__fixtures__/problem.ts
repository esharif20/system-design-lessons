// A small problem for unit tests, independent of content/problems.
import { DesignGraph, Problem, type SimResult } from "@/src/contracts";

const ref = { book: "ddia-1e", chapter: 1, page: 37, section: "Approaches for Coping with Load" };
const client = { id: "c", type: "client", profile: "browser", params: {} };
const app = (instances = 1) => ({ id: "a", type: "app_server", profile: "generic", params: { instances } });
const db = (params: Record<string, number> = {}) => ({ id: "d", type: "database", profile: "generic", params });
const toApp = { id: "e1", from: "c", to: "a" };

export const start = DesignGraph.parse({ version: 1, nodes: [client, app(), db()], edges: [toApp, { id: "e2", from: "a", to: "d" }] });
export const cacheAside = DesignGraph.parse({
  version: 1,
  nodes: [client, app(), { id: "k", type: "cache", profile: "generic", params: { hitRate: 0.9 } }, db()],
  edges: [toApp, { id: "e2", from: "a", to: "k" }, { id: "e3", from: "a", to: "d", order: 1, missOf: "e2" }],
});
export const replicas = DesignGraph.parse({ version: 1, nodes: [client, app(), db({ replicas: 3 })], edges: start.edges });
export const moreApp = DesignGraph.parse({ version: 1, nodes: [client, app(4), db()], edges: start.edges });

const tc = (id: string, burst?: object) => ({
  id,
  label: id,
  load: { rps: 100, durationS: 10, operations: [{ name: "read", share: 1, kind: "read" }], ...(burst ? { burst } : {}) },
  invariants: [{ id: "p99", kind: "p99_below", ms: 100 }],
  seed: 1,
});

export const problem = Problem.parse({
  id: "tiny",
  title: "Tiny",
  pattern: "P3",
  tier: "warmup",
  minutes: 5,
  format: "fix",
  briefMd: "Fix it.",
  refs: [ref],
  params: {
    rps: { label: "Load", min: 50, max: 200, default: 100, target: { kind: "rps" } },
    burst: { label: "Burst", min: 2, max: 4, default: 3, target: { kind: "burst" } },
    dbMs: { label: "DB time", min: 1, max: 10, default: 5, target: { kind: "node", nodeType: "database", param: "serviceMs" } },
  },
  start,
  palette: ["client", "app_server", "cache", "database"],
  testCases: [tc("main"), tc("spike", { atS: 2, durationS: 2, multiplier: 3 })],
  approaches: [
    {
      id: "cache-aside",
      rank: 2,
      title: "Cache",
      graph: cacheAside,
      matches: ["cache:aside"],
      tradeoffsMd: "Cheap.",
      expect: [{ testCase: "main", pass: ["p99"] }],
      probes: [
        { id: "cold", label: "Cold", lessonMd: "Cold.", patch: [{ nodeType: "cache", params: { hitRate: 0.2 } }] },
        { id: "q-down", label: "Queue down", lessonMd: "Down.", failures: [{ nodeId: "*", nodeType: "queue", atS: 1, durationS: 1, kind: "down" }] },
      ],
      feedback: [
        { type: "note", md: "p99 %{p99} ms, cold %{cold.p99} ms at %{rps} rps." },
        { type: "actionable", when: { all: ["probe-fails:cold"] }, md: "Cold fails." },
        { type: "note", when: { all: ["probe-passes:cold"] }, md: "Cold holds." },
        { type: "note", md: "Lag %{lagP99} ms." },
      ],
    },
    { id: "replicas", rank: 1, title: "Replicas", graph: replicas, matches: ["db:replicas"], tradeoffsMd: "Copies.", expect: [{ testCase: "main", pass: ["p99"] }] },
  ],
  wrong: [
    { id: "more-app", title: "More app", graph: moreApp, matches: ["tier:scale-out", "fails:main.p99"], whyMd: "Still %{p99} ms.", claims: [{ kind: "fails", invariants: ["p99"] }] },
    { id: "nothing", title: "Nothing", graph: start, matches: ["saturated:database"], unless: ["tier:scale-out"], whyMd: "No change.", claims: [{ kind: "bottleneck", nodeType: "database" }] },
  ],
});

// A SimResult with only what the classifier and feedback read.
export function result(over: Partial<SimResult> & { p99?: number; util?: Record<string, number> } = {}): SimResult {
  const { p99 = 50, util = { d: 0.5 }, ...rest } = over;
  const ids = Object.keys(util);
  const top = ids.reduce((a, b) => (util[b] > util[a] ? b : a), ids[0]);
  return {
    version: 1,
    method: "des",
    graphHash: "x",
    testCaseId: "main",
    seed: 1,
    ops: { read: { count: 100, meanMs: p99 / 2, p50Ms: p99 / 2, p95Ms: p99, p99Ms: p99, throughputRps: 100, errorRate: 0, histogram: { binEdgesMs: [0, 1], counts: [1] } } },
    nodes: ids.map((id) => ({ id, utilisation: util[id], throughputRps: 100, bottleneck: id === top })),
    monthlyCostUsd: 12.4,
    invariants: [{ id: "p99", pass: p99 < 100, actual: p99, threshold: 100, label: "p99" }],
    warnings: [],
    ...rest,
  };
}
