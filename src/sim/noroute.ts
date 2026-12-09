// A request needs somewhere to go. If no client sends an operation anywhere (there is no client, or no
// arrow from a client that this operation takes), every request of it fails. Without this, requests
// "finished" at the client in 0 ms and an unconnected design passed every check.
import type { DesignGraph, SimResult, TestCase } from "@/src/contracts";
import { evaluateInvariants } from "./metrics";

export function unroutedOps(graph: DesignGraph, tc: TestCase): string[] {
  const type = new Map(graph.nodes.map((n) => [n.id, n.type]));
  const fromClient = graph.edges.filter((e) => type.get(e.from) === "client" && e.to !== e.from && type.has(e.to) && type.get(e.to) !== "client");
  return tc.load.operations.map((o) => o.name).filter((op) => !fromClient.some((e) => !e.ops || e.ops.includes(op)));
}

export function failUnrouted(graph: DesignGraph, tc: TestCase, r: SimResult): SimResult {
  const bad = unroutedOps(graph, tc);
  if (bad.length === 0) return r;
  const ops = { ...r.ops };
  for (const op of bad) if (ops[op]) ops[op] = { ...ops[op], errorRate: 1, throughputRps: 0 };
  const errorShare = tc.load.operations.reduce((s, o) => s + o.share * (bad.includes(o.name) ? 1 : (ops[o.name]?.errorRate ?? 0)), 0);
  const invariants = evaluateInvariants(tc, ops, r.monthlyCostUsd).map((res, i) => {
    const inv = tc.invariants[i];
    if (inv.kind === "p99_below" && (inv.op ? bad.includes(inv.op) : true)) return { ...res, pass: false, label: `${res.label}: no requests got through` };
    if (inv.kind === "error_rate_below") return { ...res, actual: Math.round(errorShare * 1e6) / 1e6, pass: errorShare < inv.max };
    return res;
  });
  const warnings = [...r.warnings, ...bad.map((op) => `no route: nothing carries ${op} requests from a client; draw an arrow from the client`)];
  return { ...r, ops, invariants, warnings };
}
