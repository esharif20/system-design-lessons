// A submitted chapter scenario counts as an attempt. It passed if the design meets every requirement
// of every test case. Data-model scenarios are marked by their counted requirements (src/scenario/recordSubmit).
import type { DesignGraph, TestCase } from "@/src/contracts";
import { engine } from "@/src/sim";
import { CAPSTONE_PATTERNS } from "./capstones";
import { recordAttempt } from "./client";

// `seed` is the capstone variant played (GH-89); 1 is the authored scenario.
export function recordCapstone(scenario: { id: string; testCases: TestCase[] }, graph: DesignGraph, seed = 1): void {
  if (!scenario.testCases.length) return;
  let passed: boolean;
  try {
    passed = scenario.testCases.every((tc) => engine.simulate(graph, tc, { maxRequests: 5000 }).invariants.every((i) => i.pass));
  } catch {
    return; // a design the simulator cannot run says nothing about what is known
  }
  recordCapstoneResult(scenario.id, seed, passed);
}

// A capstone judged elsewhere: model capstones are marked by their counted requirements (GH-89 §3).
export function recordCapstoneResult(id: string, seed: number, passed: boolean): void {
  // An interview slice (GH-93) is recorded as its own kind, so Today can tell rounds from chapter capstones.
  void recordAttempt({ itemKind: id.startsWith("slice.") ? "slice" : "capstone", itemId: id, patternIds: CAPSTONE_PATTERNS[id] ?? [], seed, passed, ms: Math.round(performance.now()) });
}
