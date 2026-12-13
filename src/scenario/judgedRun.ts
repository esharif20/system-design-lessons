// One design under one case, with its checks and its numbers. The numbers are medians over runs with
// prices and speeds drawn from their ranges, which skew high, so a design that meets a check can miss it
// there. Whether it met its checks is read from the run the grade uses (src/review/codeGrade.ts).
import { SIM_LIMITS, type DesignGraph, type SimResult, type TestCase } from "@/src/contracts";
import type { SimClient } from "./simClient";

// The run the grade uses, on its own.
export const gradedRun = (sim: SimClient, graph: DesignGraph, testCase: TestCase): Promise<SimResult> =>
  sim.run<SimResult>({ kind: "simulate", graph, testCase, opts: { seed: testCase.seed, maxRequests: SIM_LIMITS.server.maxRequests } });

export async function judgedRun(sim: SimClient, graph: DesignGraph, testCase: TestCase, opts: { runs: number; maxRequests: number }): Promise<SimResult> {
  const judged = await gradedRun(sim, graph, testCase);
  const spread = await sim.run<SimResult>({ kind: "monte_carlo", graph, testCase, opts });
  return { ...spread, invariants: judged.invariants };
}
