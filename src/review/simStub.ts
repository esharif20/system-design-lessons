// Stand-in for src/sim until lane A lands; swap this export for `@/src/sim` then. It implements the
// SimEngine contract with a crude open-network estimate (each node an M/M/1 queue at its share of the
// load) so the reviewer's run_simulation tool and code grading have plausible numbers to work with.
import { graphHash, type DesignGraph, type InvariantResult, type SimEngine, type SimResult, type TestCase } from "@/src/contracts";

const DEFAULT_SERVICE_MS = 10;

function estimate(graph: DesignGraph, tc: TestCase, method: SimResult["method"], seed: number): SimResult {
  const rps = tc.load.rps;
  const nodes = graph.nodes
    .filter((n) => n.type !== "client")
    .map((n) => {
      const serviceMs = n.params.serviceMs ?? DEFAULT_SERVICE_MS;
      const servers = (n.params.instances ?? 1) * (n.params.concurrency ?? 1) * (n.params.replicas ?? 1) * (n.params.shards ?? 1);
      return { id: n.id, serviceMs, utilisation: (rps * serviceMs) / 1000 / servers };
    });
  const maxU = Math.max(0, ...nodes.map((n) => n.utilisation));
  const meanMs = nodes.reduce((t, n) => t + (n.utilisation < 1 ? n.serviceMs / (1 - n.utilisation) : 10_000), 0);
  const p99Ms = meanMs * Math.log(100); // exponential tail
  const ops = Object.fromEntries(
    tc.load.operations.map((o) => [
      o.name,
      { count: Math.round(rps * o.share * tc.load.durationS), meanMs, p50Ms: meanMs * Math.LN2, p95Ms: meanMs * Math.log(20), p99Ms, throughputRps: rps * o.share, errorRate: maxU >= 1 ? 1 - 1 / maxU : 0, histogram: { binEdgesMs: [0, p99Ms], counts: [0] } },
    ]),
  );
  const invariants: InvariantResult[] = tc.invariants.map((inv) => {
    switch (inv.kind) {
      case "p99_below":
        return { id: inv.id, pass: p99Ms < inv.ms, actual: p99Ms, threshold: inv.ms, label: `p99 below ${inv.ms} ms` };
      case "error_rate_below": {
        const err = maxU >= 1 ? 1 - 1 / maxU : 0;
        return { id: inv.id, pass: err < inv.max, actual: err, threshold: inv.max, label: `errors below ${inv.max * 100}%` };
      }
      case "throughput_at_least": {
        const tput = maxU >= 1 ? rps / maxU : rps;
        return { id: inv.id, pass: tput >= inv.rps, actual: tput, threshold: inv.rps, label: `throughput at least ${inv.rps}/s` };
      }
      case "monthly_cost_below":
        return { id: inv.id, pass: true, actual: 0, threshold: inv.usd, label: `cost below $${inv.usd} a month` };
    }
  });
  return {
    version: 1,
    method,
    graphHash: graphHash(graph),
    testCaseId: tc.id,
    seed,
    ops,
    nodes: nodes.map((n) => ({ id: n.id, utilisation: n.utilisation, throughputRps: rps, bottleneck: n.utilisation === maxU && maxU > 0 })),
    monthlyCostUsd: 0,
    invariants,
    warnings: ["simulator stub: numbers are rough until the real engine lands"],
  };
}

export const simEngine: SimEngine = {
  analyse: (g, tc) => estimate(g, tc, "analytical", tc.seed),
  simulate: (g, tc, opts) => estimate(g, tc, "des", opts?.seed ?? tc.seed),
  monteCarlo: (g, tc, opts) => estimate(g, tc, "monte_carlo", opts.seed ?? tc.seed),
  compareDesigns: (designs, tc, opts) => ({
    results: Object.fromEntries(designs.map((d) => [d.id, estimate(d.graph, tc, "monte_carlo", opts.seed ?? tc.seed)])),
    wins: [],
  }),
};
