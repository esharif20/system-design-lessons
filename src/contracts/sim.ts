// Test cases the simulator runs, and the result it returns. Results are plain JSON: they cross the
// Web Worker boundary and are passed to the reviewer model.
import { z } from "zod";
import { ComponentType } from "./components";
import type { DesignGraph } from "./graph";

export const Operation = z.object({
  name: z.string().min(1), // matched by GraphEdge.ops
  share: z.number().min(0).max(1), // fraction of arrivals; shares sum to 1
  kind: z.enum(["read", "write"]), // picks the profile's read or write service time
  // Component types that can answer this operation: a request has to reach one of them to count.
  // Absent: a read needs any store (cache, database, object store, search index), a write a
  // database or object store. A cache counts only with a store behind it, unless this list names
  // cache and no other store (the cache is then the source of truth). See src/sim/noroute.ts.
  servedBy: z.array(ComponentType).min(1).optional(),
  // Catalogue profile ids that can answer it, where the type alone is not enough: a hard question
  // needs a large model, not any llm_call (GH-102). Absent: any profile of a servedBy type will do.
  profiles: z.array(z.string().min(1)).min(1).optional(),
  // How many distinct callers share this operation's traffic, evenly. A rate limiter then counts each
  // of them apart: its `rps` is what one caller may send. 1 is a single caller with an allowance of its
  // own. Absent: the limiter cannot tell callers apart, and every operation that leaves this out shares
  // one allowance, as at a waiting room or a limit on the whole service.
  clients: z.number().int().positive().optional(),
  // What one reply weighs, for the data-transfer line of the bill (GH-124). Absent: not charged.
  replyBytes: z.number().positive().optional(),
});

export const LoadProfile = z.object({
  rps: z.number().positive(), // open-loop Poisson arrivals at every client node, total
  durationS: z.number().positive(),
  warmupS: z.number().nonnegative().default(0), // excluded from metrics
  operations: z
    .array(Operation)
    .min(1)
    .refine((ops) => Math.abs(ops.reduce((t, o) => t + o.share, 0) - 1) < 1e-6, "operation shares must sum to 1"),
  burst: z
    .object({ atS: z.number().nonnegative(), durationS: z.number().positive(), multiplier: z.number().positive() })
    .optional(),
});

export const Failure = z.object({
  nodeId: z.string(),
  // A learner's board has its own node ids, so a failure written against a reference's "db" would
  // miss it. When the design has no node `nodeId`, the failure hits every node of this type.
  nodeType: ComponentType.optional(),
  // With nodeType: only the boxes of that type this operation's arrows reach, so a case can name "the
  // database that takes click_event" on any board. Absent: every box of the type.
  op: z.string().min(1).optional(),
  // With op: leave out the boxes this other operation reaches too, unless that would leave none. Arrows do
  // not say read or write, so this tells the store `op` writes from one it only reads: "the log that send
  // writes, and not the preferences its workers read", with notOp the operation that changes preferences.
  notOp: z.string().min(1).optional(),
  // With op, in place of nodeType: the boxes a queue hands this operation to, a worker or an app server
  // alike. "The workers that send the sale", on any board.
  fromQueue: z.literal(true).optional(),
  atS: z.number().nonnegative(),
  durationS: z.number().positive(),
  kind: z.enum(["down", "slow"]),
  factor: z.number().positive().optional(), // for "slow": service time multiplier
  // For "down": how many of the node's instances fail (app servers, workers, database replicas or
  // shards); the rest keep serving. Absent, or at least the node's instance count: the whole node.
  instances: z.number().int().positive().optional(),
});
export type Failure = z.infer<typeof Failure>;

export const Invariant = z.discriminatedUnion("kind", [
  // Without `op`, the check applies to the worst operation.
  z.object({ id: z.string(), kind: z.literal("p99_below"), op: z.string().optional(), ms: z.number().positive() }),
  z.object({ id: z.string(), kind: z.literal("error_rate_below"), max: z.number().min(0).max(1) }),
  z.object({ id: z.string(), kind: z.literal("throughput_at_least"), rps: z.number().positive() }),
  z.object({ id: z.string(), kind: z.literal("monthly_cost_below"), usd: z.number().positive() }),
  // Judged on SimResult.queueLagMs.p99Ms. A design that puts nothing off has no lag to judge and passes;
  // the latency checks still hold it to account. With `op`, judged on that operation's own wait
  // (SimResult.opLagMs), which one p99 over all the queued work can hide.
  z.object({ id: z.string(), kind: z.literal("queue_lag_below"), op: z.string().min(1).optional(), ms: z.number().positive() }),
]);
export type Invariant = z.infer<typeof Invariant>;

// A timeline (GH-96): the rate changes at clock times, as when an email lands at 9:05. Each segment
// sets the rate from `atS` for `durationS` seconds; with `toRps` it ramps linearly from `rps` to it.
// With `op`, only that operation's rate is set; without, the total, split by the operations' shares.
// Where segments overlap for an operation, the later one in the list wins. Outside every segment
// the steady `load.rps` applies, and a burst multiplies whatever rate is in force.
export const ScheduleSegment = z.object({
  atS: z.number().nonnegative(),
  durationS: z.number().positive(),
  rps: z.number().nonnegative(),
  toRps: z.number().nonnegative().optional(),
  op: z.string().optional(),
  label: z.string().optional(), // what happens then ("the email lands"), marked on the timeline
});
export type ScheduleSegment = z.infer<typeof ScheduleSegment>;

export const TestCase = z.object({
  id: z.string().min(1),
  label: z.string(),
  load: LoadProfile,
  schedule: z.array(ScheduleSegment).optional(), // absent: steady load, and the result has no series
  startsAt: z.string().regex(/^\d\d:\d\d$/).optional(), // wall clock at 0 s ("09:00"), for the timeline's labels
  failures: z.array(Failure).default([]),
  invariants: z.array(Invariant).default([]),
  // How many cells like the one that runs make up the whole service, so a bill is for all of it (GH-124).
  // The loader sets it from simScale; absent is 1.
  cells: z.number().int().positive().optional(),
  // From the problem's work: how many times the average this load is, for what the bill charges per use.
  peakToAverage: z.number().min(1).optional(),
  seed: z.number().int().nonnegative(),
});
export type TestCase = z.infer<typeof TestCase>;

export type Histogram = { binEdgesMs: number[]; counts: number[] }; // counts.length = binEdgesMs.length - 1
export type OpMetrics = {
  count: number;
  meanMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  throughputRps: number;
  errorRate: number; // 0..1
  histogram: Histogram;
};
export type NodeMetrics = {
  id: string;
  utilisation: number; // 0..1+ (above 1 means saturated)
  throughputRps: number;
  bottleneck: boolean; // highest utilisation in the graph
};
export type Band = { p5: number; p50: number; p95: number };
export type InvariantResult = { id: string; pass: boolean; actual: number; threshold: number; label: string };

export type SimResult = {
  version: 1;
  method: "analytical" | "des" | "monte_carlo";
  graphHash: string;
  testCaseId: string;
  seed: number;
  ops: Record<string, OpMetrics>; // keyed by Operation.name
  nodes: NodeMetrics[];
  monthlyCostUsd: number; // the whole service (every cell): see bill() in src/sim/bill.ts
  // How late work nobody waits for is done: a queue's messages, and async calls sent straight to another
  // box. Only when the graph has either.
  queueLagMs?: { p50Ms: number; p99Ms: number };
  // The same for one operation's work. Only operations a lag check names, and only where something puts them off.
  opLagMs?: Record<string, { p50Ms: number; p99Ms: number }>;
  invariants: InvariantResult[];
  bands?: Record<string, Band>; // monte_carlo only; keys "<op>.p99Ms", "monthlyCostUsd", ...
  samples?: Record<string, number[]>; // monte_carlo only; one value per run, same keys, for histograms
  scaledDurationS?: number; // set when the run was shortened to fit the request budget
  series?: Series; // des only: when the test case has a schedule or opts.series is set (GH-96)
  warnings: string[]; // unconnected nodes, saturated nodes, ignored edges, unstable analytical result
};

// One window of simulated time on the timeline. Requests count in the window they arrived in, node
// work in the window it started in, queue messages in the window they were enqueued in.
export type SeriesWindow = {
  atS: number; // window start on the test case's clock (seconds, unscaled)
  rps: number; // arrivals per second of simulated time
  ops: Record<string, { count: number; p99Ms: number; errorRate: number }>;
  nodes: Record<string, number>; // utilisation by node id, 0..1+
  queueLagP99Ms?: number; // only when the result has queueLagMs
};
// windowS is on the test case's clock; when the run was scaled, each window covers windowS times
// scaledDurationS / durationS of simulated time. Warm-up windows are included.
export type Series = { windowS: number; windows: SeriesWindow[] };

export type CompareResult = {
  results: Record<string, SimResult>; // by design id
  wins: { a: string; b: string; metric: string; aBetterShare: number }[]; // "A beats B in 92% of runs"
};

// Budgets. A run simulates at most maxRequests arrivals: when rps * durationS exceeds it, the
// simulated window is shortened to maxRequests / rps (bursts and failures scale with it), the result
// gets scaledDurationS and a warning. Deterministic for a given input.
export const SIM_LIMITS = {
  browser: { maxRequests: 200_000, monteCarloRuns: 50, monteCarloMaxRequests: 20_000 },
  server: { maxRequests: 50_000, monteCarloRuns: 20, monteCarloMaxRequests: 10_000 }, // run_simulation on Vercel
} as const;

// Engine entry points (src/sim/index.ts). opts.seed, when given, overrides testCase.seed. Pure TypeScript: they run in the browser Worker and in
// Node (the reviewer's run_simulation tool). Deterministic for a given graph, test case and seed.
export interface SimEngine {
  analyse(graph: DesignGraph, testCase: TestCase): SimResult;
  // opts.series: true forces a series on a steady run, false drops it from a scheduled one.
  simulate(graph: DesignGraph, testCase: TestCase, opts?: { seed?: number; maxRequests?: number; series?: boolean }): SimResult;
  monteCarlo(graph: DesignGraph, testCase: TestCase, opts: { seed?: number; runs: number; maxRequests?: number }): SimResult;
  compareDesigns(
    designs: { id: string; graph: DesignGraph }[],
    testCase: TestCase,
    opts: { seed?: number; runs: number; maxRequests?: number }, // server callers pass SIM_LIMITS.server
  ): CompareResult;
}

// "Predict, then run" (GH-58): the learner's guess before a run, kept with the run and sent with the
// submitted design so the reviewer can ask about a large miss. Never graded. Numbers and node ids
// only: the free-text "why was it different?" stays in the browser.
export const Prediction = z.object({
  graphHash: z.string(), // the design it was made for
  testCaseId: z.string(),
  probeId: z.string().optional(), // set when it was made before a "Break it" probe
  at: z.string(), // ISO time
  skipped: z.boolean(),
  op: z.string(), // the operation whose p99 was guessed
  guess: z.object({ nodeId: z.string(), p99Ms: z.number().positive() }).optional(), // absent when skipped
  actual: z.object({ nodeId: z.string(), p99Ms: z.number().nonnegative() }).optional(), // absent until the run finishes
});
export type Prediction = z.infer<typeof Prediction>;
