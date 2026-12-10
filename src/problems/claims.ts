// Checking a claim about a design against one simulator run, with a margin: CI uses it for wrong designs
// and spot-question options, so no outcome the learner is graded on sits on a coin flip. Pure.
import type { Claim, DesignGraph, Invariant, InvariantResult, Probe, SimResult, TestCase } from "@/src/contracts";
import { applyProbe } from "@/src/sim/probe";
import { run, type Sim } from "./feedback";

export const MARGIN = 0.2; // a pass or fail sits at least this far from its threshold

export type Verdict = "holds" | "fails" | "close";

// Clear pass, clear fail, or within the margin of the threshold.
export function invariantVerdict(inv: Invariant, r: InvariantResult): "pass" | "fail" | "close" {
  const higherIsBad = inv.kind !== "throughput_at_least";
  const hi = r.threshold * (1 + MARGIN);
  const lo = r.threshold * (1 - MARGIN);
  if (higherIsBad) return r.actual <= lo && r.pass ? "pass" : r.actual >= hi && !r.pass ? "fail" : "close";
  return r.actual >= hi && r.pass ? "pass" : r.actual <= lo && !r.pass ? "fail" : "close";
}

const worstP99 = (r: SimResult) => Math.max(...Object.values(r.ops).map((o) => o.p99Ms));

export function claimVerdict(graph: DesignGraph, tc: TestCase, r: SimResult, claim: Claim): Verdict {
  if (claim.kind === "fails") {
    const vs = tc.invariants.map((inv) => ({ id: inv.id, v: invariantVerdict(inv, r.invariants.find((x) => x.id === inv.id)!) }));
    if (vs.some((x) => x.v === "close")) return "close";
    const failed = vs.filter((x) => x.v === "fail").map((x) => x.id).sort();
    return JSON.stringify(failed) === JSON.stringify([...claim.invariants].sort()) ? "holds" : "fails";
  }
  if (claim.kind === "bottleneck") {
    const top = r.nodes.find((n) => n.bottleneck);
    return graph.nodes.find((n) => n.id === top?.id)?.type === claim.nodeType ? "holds" : "fails";
  }
  if (claim.kind === "count") throw new Error("count claims are checked on data models (src/problems/model.ts)");
  const p99 = claim.op ? (r.ops[claim.op]?.p99Ms ?? 0) : worstP99(r);
  return p99 >= claim.ms * (1 + MARGIN) ? "holds" : p99 <= claim.ms * (1 - MARGIN) ? "fails" : "close";
}

// Runs the claim's test case (after its probe, if any) and judges the claim. `testCases` and `probes`
// come from the problem; the first test case is the default.
export function checkClaim(sim: Sim, graph: DesignGraph, testCases: TestCase[], claim: Claim, opts: { seed?: number; probes?: Probe[] } = {}): { verdict: Verdict; result: SimResult } {
  const base = testCases.find((t) => t.id === (claim.testCase ?? testCases[0].id));
  if (!base) throw new Error(`unknown test case ${claim.testCase}`);
  const probe = claim.probe ? opts.probes?.find((p) => p.id === claim.probe) : undefined;
  if (claim.probe && !probe) throw new Error(`unknown probe ${claim.probe}`);
  const p = probe ? applyProbe(graph, base, probe) : { graph, testCase: base };
  const result = run(sim, p.graph, p.testCase, opts.seed);
  // The probe's failures and burst change the run, not the pass bar: judge against the same invariants.
  return { verdict: claimVerdict(p.graph, p.testCase, result, claim), result };
}
