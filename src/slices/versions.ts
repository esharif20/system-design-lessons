// GH-93 build mode: every run is a version. A version keeps what the board was and how it did, so the
// next run can be read against it (the ghost) and the list says what changed between them.
import { graphHash, type DesignGraph, type SimResult, type TestCase } from "@/src/contracts";
import { TYPE_LABEL } from "@/src/scenario/componentMeta";

export type CaseResult = { caseId: string; pass: boolean; met: number; total: number; p99Ms: Record<string, number>; errorRate: number; servedRps: number; failed: string[]; costUsd: number; queueLagP99Ms?: number; opLagP99Ms?: Record<string, number> };
export type Version = {
  n: number;
  hash: string;
  graph: DesignGraph;
  passed: boolean;
  met: number;
  total: number;
  costUsd: number; // the dearest case
  cases: CaseResult[];
};

export function caseResult(tc: TestCase, r: SimResult): CaseResult {
  const met = r.invariants.filter((i) => i.pass).length;
  const errors = tc.invariants.find((i) => i.kind === "error_rate_below")?.id;
  return {
    caseId: tc.id,
    pass: met === r.invariants.length,
    met,
    total: r.invariants.length,
    p99Ms: Object.fromEntries(Object.entries(r.ops).map(([op, m]) => [op, m.p99Ms])),
    // As its check judges it, over every request. One operation's own rate can be far higher.
    errorRate: r.invariants.find((i) => i.id === errors)?.actual ?? 0,
    servedRps: Object.values(r.ops).reduce((t, m) => t + m.throughputRps, 0), // as the check itself adds it up
    costUsd: r.monthlyCostUsd, // each case has its own load, so its own bill
    failed: r.invariants.filter((i) => !i.pass).map((i) => i.id),
    ...(r.queueLagMs ? { queueLagP99Ms: r.queueLagMs.p99Ms } : {}),
    ...(r.opLagMs ? { opLagP99Ms: Object.fromEntries(Object.entries(r.opLagMs).map(([op, l]) => [op, l.p99Ms])) } : {}),
  };
}

export function makeVersion(n: number, graph: DesignGraph, cases: readonly TestCase[], results: readonly SimResult[]): Version {
  const cr = cases.map((tc, i) => caseResult(tc, results[i]));
  const met = cr.reduce((t, c) => t + c.met, 0);
  const total = cr.reduce((t, c) => t + c.total, 0);
  return { n, hash: graphHash(graph), graph, passed: met === total, met, total, costUsd: Math.max(0, ...results.map((r) => r.monthlyCostUsd)), cases: cr };
}

// What changed on the board between two versions, in the words of the palette: "Cache added",
// "App server: instances 10 → 12". Matched by type, since a learner may redraw a box with a new id.
export function boardDiff(prev: DesignGraph, next: DesignGraph): string[] {
  const out: string[] = [];
  const byType = (g: DesignGraph) => {
    const m = new Map<string, DesignGraph["nodes"]>();
    for (const n of g.nodes) m.set(n.type, [...(m.get(n.type) ?? []), n]);
    return m;
  };
  const a = byType(prev);
  const b = byType(next);
  for (const [type, nodes] of b) {
    const name = TYPE_LABEL[type as keyof typeof TYPE_LABEL] ?? type;
    const before = a.get(type) ?? [];
    if (nodes.length > before.length) out.push(`${name} added`);
    if (nodes.length === 1 && before.length === 1) {
      const [x, y] = [before[0], nodes[0]];
      if (x.profile !== y.profile) out.push(`${name}: ${x.profile} → ${y.profile}`);
      for (const k of [...new Set([...Object.keys(x.params), ...Object.keys(y.params)])].sort()) {
        if (x.params[k] !== y.params[k]) out.push(`${name}: ${k} ${x.params[k] ?? "default"} → ${y.params[k] ?? "default"}`);
      }
    }
  }
  for (const [type, nodes] of a) if (nodes.length > (b.get(type)?.length ?? 0)) out.push(`${TYPE_LABEL[type as keyof typeof TYPE_LABEL] ?? type} removed`);
  const edges = next.edges.length - prev.edges.length;
  if (edges) out.push(`${Math.abs(edges)} ${Math.abs(edges) === 1 ? "arrow" : "arrows"} ${edges > 0 ? "added" : "removed"}`);
  return out;
}

// A run of an unchanged board is the same version, not a new one: the seed is fixed, so it would
// print the same numbers.
export function addVersion(list: readonly Version[], v: Omit<Version, "n">): Version[] {
  const last = list.at(-1);
  if (last && last.hash === v.hash) return [...list];
  return [...list, { ...v, n: (last?.n ?? 0) + 1 }];
}

// The number a check is judged on, from one case's result: what the run bar prints now, and what the
// ghost prints for the version before.
export function checkValue(inv: TestCase["invariants"][number], c: CaseResult): number {
  switch (inv.kind) {
    case "p99_below":
      return inv.op ? (c.p99Ms[inv.op] ?? 0) : Math.max(0, ...Object.values(c.p99Ms));
    case "error_rate_below":
      return c.errorRate;
    case "monthly_cost_below":
      return c.costUsd;
    case "throughput_at_least":
      return c.servedRps;
    case "queue_lag_below":
      return (inv.op ? c.opLagP99Ms?.[inv.op] : c.queueLagP99Ms) ?? 0; // no queue on the board: no lag, as the engine judges it
  }
}
