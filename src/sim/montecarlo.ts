// Monte Carlo: repeat the DES with every catalogue parameter drawn from its range (triangular around
// the typical value) and a fresh seed per run. Draws are keyed by run and parameter name, so two
// designs that share a node id share its draws and its random streams: comparisons then show the
// design's effect rather than sampling noise ("B beats A in 92% of runs").
import { DesignGraph, SIM_LIMITS, TestCase, type Band, type CompareResult, type NodeMetrics, type OpMetrics, type SimResult } from "@/src/contracts";
import { simulate } from "./des";
import { evaluateInvariants, markBottlenecks, quantileSorted, round } from "./metrics";
import type { Pick } from "./model";
import { hash32, mulberry32, triangular } from "./rng";

export type MonteCarloOptions = { seed?: number; runs: number; maxRequests?: number };

export const runSeed = (seed: number, run: number) => hash32(`run:${run}`, seed);
export const samplePick = (seed: number): Pick => (range, key) => triangular(mulberry32(hash32(key, seed)), range.low, range.typical, range.high);

const OP_KEYS = ["meanMs", "p50Ms", "p95Ms", "p99Ms", "errorRate", "throughputRps"] as const;

export function monteCarlo(graphIn: DesignGraph, testCaseIn: TestCase, opts: MonteCarloOptions): SimResult {
  const graph = DesignGraph.parse(graphIn);
  const tc = TestCase.parse(testCaseIn);
  const seed = opts.seed ?? tc.seed;
  const warnings: string[] = [];
  const cap = SIM_LIMITS.browser.monteCarloRuns;
  let runs = Math.max(1, Math.floor(opts.runs));
  if (runs > cap) {
    warnings.push(`runs capped at ${cap}`);
    runs = cap;
  }
  const maxRequests = opts.maxRequests ?? SIM_LIMITS.browser.monteCarloMaxRequests;

  const results: SimResult[] = [];
  for (let i = 0; i < runs; i++) {
    const s = runSeed(seed, i);
    results.push(simulate(graph, tc, { seed: s, maxRequests, series: false }, samplePick(s)));
  }

  const samples: Record<string, number[]> = {};
  const add = (k: string, v: number) => (samples[k] ??= []).push(v);
  for (const r of results) {
    for (const [name, o] of Object.entries(r.ops)) for (const k of OP_KEYS) add(`${name}.${k}`, o[k]);
    add("monthlyCostUsd", r.monthlyCostUsd);
    if (r.queueLagMs) {
      add("queueLagMs.p50Ms", r.queueLagMs.p50Ms);
      add("queueLagMs.p99Ms", r.queueLagMs.p99Ms);
    }
    for (const n of r.nodes) add(`node.${n.id}.utilisation`, n.utilisation);
  }
  const bands: Record<string, Band> = {};
  for (const [k, xs] of Object.entries(samples)) {
    const sorted = [...xs].sort((a, b) => a - b);
    bands[k] = { p5: round(quantileSorted(sorted, 0.05)), p50: round(quantileSorted(sorted, 0.5)), p95: round(quantileSorted(sorted, 0.95)) };
  }

  // The headline numbers are the medians across runs; the histogram is the first run's.
  const first = results[0];
  const ops: Record<string, OpMetrics> = {};
  for (const [name, o] of Object.entries(first.ops)) {
    ops[name] = { ...o, count: Math.round(results.reduce((s, r) => s + (r.ops[name]?.count ?? 0), 0) / runs) };
    for (const k of OP_KEYS) ops[name][k] = bands[`${name}.${k}`].p50;
  }
  const nodes = markBottlenecks(first.nodes.map((n): NodeMetrics => ({ ...n, utilisation: bands[`node.${n.id}.utilisation`].p50 })));
  const monthlyCostUsd = bands.monthlyCostUsd.p50;
  for (const r of results) for (const w of r.warnings) if (!w.startsWith("saturated: ") && !warnings.includes(w)) warnings.push(w);
  for (const n of nodes) if (n.utilisation >= 1) warnings.push(`saturated: ${n.id}`);

  const queueLagMs = first.queueLagMs ? { p50Ms: bands["queueLagMs.p50Ms"].p50, p99Ms: bands["queueLagMs.p99Ms"].p50 } : undefined;
  // Not a sample or a band: those keys name the operations themselves, and what they show a learner.
  const mid = (xs: number[]) => round(quantileSorted(xs.sort((a, b) => a - b), 0.5));
  const lagged = [...new Set(results.flatMap((r) => Object.keys(r.opLagMs ?? {})))];
  const opLagMs = Object.fromEntries(lagged.map((op) => {
    const each = results.flatMap((r) => r.opLagMs?.[op] ?? []);
    return [op, { p50Ms: mid(each.map((l) => l.p50Ms)), p99Ms: mid(each.map((l) => l.p99Ms)) }];
  }));
  return {
    ...first,
    method: "monte_carlo",
    seed,
    ops,
    nodes,
    monthlyCostUsd,
    ...(queueLagMs ? { queueLagMs } : {}),
    ...(lagged.length ? { opLagMs } : {}),
    invariants: evaluateInvariants(tc, ops, monthlyCostUsd, queueLagMs, opLagMs),
    bands,
    samples,
    warnings,
  };
}

// Lower is better for every compared metric.
export function compareDesigns(designs: { id: string; graph: DesignGraph }[], testCase: TestCase, opts: MonteCarloOptions): CompareResult {
  const results: Record<string, SimResult> = {};
  for (const d of designs) results[d.id] = monteCarlo(d.graph, testCase, opts);
  const wins: CompareResult["wins"] = [];
  for (let i = 0; i < designs.length; i++) {
    for (let j = i + 1; j < designs.length; j++) {
      const a = results[designs[i].id];
      const b = results[designs[j].id];
      const metrics = Object.keys(a.samples!).filter((k) => (k.endsWith(".p99Ms") || k.endsWith(".errorRate") || k === "monthlyCostUsd") && !k.startsWith("node.") && b.samples![k]);
      for (const metric of metrics) {
        const xa = a.samples![metric];
        const xb = b.samples![metric];
        const n = Math.min(xa.length, xb.length);
        let score = 0;
        for (let r = 0; r < n; r++) score += xa[r] < xb[r] ? 1 : xa[r] === xb[r] ? 0.5 : 0;
        wins.push({ a: designs[i].id, b: designs[j].id, metric, aBetterShare: round(n ? score / n : 0.5) });
      }
    }
  }
  return { results, wins };
}
