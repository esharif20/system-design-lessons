// Shared result helpers: percentiles, histograms, invariants and the bottleneck mark.
import type { Histogram, InvariantResult, NodeMetrics, OpMetrics, TestCase, SimResult } from "@/src/contracts";

export const HISTOGRAM_BINS = 40;

// Linear interpolation between order statistics (the common "type 7" definition).
export function quantileSorted(xs: ArrayLike<number>, q: number): number {
  const n = xs.length;
  if (n === 0) return 0;
  const h = (n - 1) * q;
  const lo = Math.floor(h);
  const hi = Math.min(n - 1, lo + 1);
  return xs[lo] + (h - lo) * (xs[hi] - xs[lo]);
}

// Equal-width bins up to 1.5x the p99 (where the shape is), with one last bin for the far tail.
export function histogramEdges(p99: number, max: number): number[] {
  const top = Math.max(p99 * 1.5, 1e-6);
  const w = top / HISTOGRAM_BINS;
  const edges = Array.from({ length: HISTOGRAM_BINS + 1 }, (_, i) => round(i * w));
  if (max > top) edges.push(round(max));
  return edges;
}

export function histogramFromSorted(xs: ArrayLike<number>, p99: number): Histogram {
  const n = xs.length;
  const edges = histogramEdges(p99, n ? xs[n - 1] : 0);
  const counts = new Array(edges.length - 1).fill(0);
  let b = 0;
  for (let i = 0; i < n; i++) {
    while (b < counts.length - 1 && xs[i] >= edges[b + 1]) b++;
    counts[b]++;
  }
  return { binEdgesMs: edges, counts };
}

export const round = (v: number, digits = 4) => {
  if (!Number.isFinite(v)) return 0;
  const f = Math.pow(10, digits);
  return Math.round(v * f) / f;
};

export function emptyOp(): OpMetrics {
  return { count: 0, meanMs: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, throughputRps: 0, errorRate: 0, histogram: { binEdgesMs: [0, 1], counts: [0] } };
}

// Highest utilisation is the bottleneck; anything saturated is one too.
export function markBottlenecks(nodes: NodeMetrics[]): NodeMetrics[] {
  const top = Math.max(0, ...nodes.map((n) => n.utilisation));
  return nodes.map((n) => ({ ...n, bottleneck: n.utilisation >= 1 || (top > 0 && n.utilisation === top) }));
}

// Rate limiters that turned requests away, and search indexes that writes reach (their refresh lag).
// Shared by the analytical layer (expected rates) and the DES (counted in the window).
export function limiterWarnings(rows: { n: { id: string; type: string; limitRps: number; indexLagMs?: number }; offered: number; rejected: number; writes: number }[], perClient = false): string[] {
  const out: string[] = [];
  for (const { n, offered, rejected, writes } of rows) {
    if (n.type === "rate_limiter" && offered > 0 && rejected / offered >= 0.0005)
      out.push(`rate limited: ${n.id} rejects ${round((rejected / offered) * 100, 1)}% (offered ${round(offered)} req/s over a limit of ${round(n.limitRps)}${perClient ? " for each client" : ""})`);
    if (n.type === "search_index" && writes > 0 && n.indexLagMs !== undefined)
      out.push(`index lag: writes to ${n.id} become searchable after about ${round(n.indexLagMs)} ms`);
  }
  return out;
}

export function saturationWarnings(nodes: NodeMetrics[]): string[] {
  return nodes.filter((n) => n.utilisation >= 1).map((n) => `saturated: ${n.id}`);
}

// The operations a lag check names: the engines measure each one's own lag only when asked.
export const lagOps = (tc: TestCase): string[] => [...new Set(tc.invariants.flatMap((i) => (i.kind === "queue_lag_below" && i.op ? [i.op] : [])))];

export function evaluateInvariants(tc: TestCase, ops: Record<string, OpMetrics>, monthlyCostUsd: number, queueLagMs?: { p99Ms: number }, opLagMs?: SimResult["opLagMs"]): InvariantResult[] {
  const list = Object.entries(ops);
  const totalCount = list.reduce((s, [, o]) => s + o.count, 0);
  // An operation whose every request failed has no latency or throughput to judge: the p99 of requests
  // that got nowhere is small and would pass (GH-51).
  const dead = (o: OpMetrics | undefined) => (o?.errorRate ?? 0) >= 1;
  const anyDead = list.some(([, o]) => dead(o));
  return tc.invariants.map((inv): InvariantResult => {
    switch (inv.kind) {
      case "p99_below": {
        // Without `op`, the worst operation decides.
        const actual = inv.op ? (ops[inv.op]?.p99Ms ?? 0) : Math.max(0, ...list.map(([, o]) => o.p99Ms));
        return { id: inv.id, pass: !(inv.op ? dead(ops[inv.op]) : anyDead) && actual < inv.ms, actual: round(actual), threshold: inv.ms, label: `p99 ${inv.op ?? "worst operation"} below ${inv.ms} ms` };
      }
      case "error_rate_below": {
        const actual = totalCount > 0 ? list.reduce((s, [, o]) => s + o.errorRate * o.count, 0) / totalCount : 0;
        return { id: inv.id, pass: actual < inv.max, actual: round(actual, 6), threshold: inv.max, label: `error rate below ${inv.max * 100}%` };
      }
      case "throughput_at_least": {
        const actual = list.reduce((s, [, o]) => s + o.throughputRps, 0);
        return { id: inv.id, pass: !anyDead && actual >= inv.rps, actual: round(actual), threshold: inv.rps, label: `throughput at least ${inv.rps} requests/s` };
      }
      case "monthly_cost_below":
        return { id: inv.id, pass: monthlyCostUsd < inv.usd, actual: round(monthlyCostUsd, 2), threshold: inv.usd, label: `monthly cost below $${inv.usd}` };
      case "queue_lag_below": {
        if (inv.op) {
          const own = opLagMs?.[inv.op];
          const actual = own?.p99Ms ?? 0;
          return { id: inv.id, pass: !dead(ops[inv.op]) && actual < inv.ms, actual: round(actual), threshold: inv.ms, label: `queue lag p99 ${inv.op} below ${inv.ms} ms${own ? "" : " (nothing puts it off in this design)"}` };
        }
        const actual = queueLagMs?.p99Ms ?? 0;
        return { id: inv.id, pass: actual < inv.ms, actual: round(actual), threshold: inv.ms, label: `queue lag p99 below ${inv.ms} ms${queueLagMs ? "" : " (no queue in this design)"}` };
      }
    }
  });
}
