// A submitted chapter scenario counts as an attempt. It passed if the design meets every requirement
// of every test case. Data-model scenarios have none the browser can check, so they are not recorded.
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
  void recordAttempt({ itemKind: "capstone", itemId: scenario.id, patternIds: CAPSTONE_PATTERNS[scenario.id] ?? [], seed, passed, ms: Math.round(performance.now()) });
}
