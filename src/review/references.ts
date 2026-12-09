// How a design does against the scenario's reference solutions: the share of Monte Carlo runs in
// which its p99 beats each reference's, on the main test case's busiest operation.
// compareDesigns has no request budget option and would run at the browser's, so this calls
// monteCarlo directly with the server's (SIM_LIMITS.server).
import { resultKey, SIM_LIMITS, type DesignGraph, type ScenarioPublic, type SimEngine, type TestCase } from "@/src/contracts";

// The operation most arrivals take, which is the one the scenario is about.
export const mainOp = (tc: TestCase) => tc.load.operations.reduce((a, b) => (b.share > a.share ? b : a)).name;

export function p99Runs(sim: SimEngine, graph: DesignGraph, tc: TestCase): number[] {
  const r = sim.monteCarlo(graph, tc, { seed: tc.seed, runs: SIM_LIMITS.server.monteCarloRuns, maxRequests: SIM_LIMITS.server.monteCarloMaxRequests });
  return r.samples?.[`${mainOp(tc)}.p99Ms`] ?? [];
}

// Run by run (the same seed gives each run the same arrivals), ties count half.
export function beatShare(mine: number[], theirs: number[]): number {
  const n = Math.min(mine.length, theirs.length);
  if (n === 0) return 0.5;
  let score = 0;
  for (let i = 0; i < n; i++) score += mine[i] < theirs[i] ? 1 : mine[i] === theirs[i] ? 0.5 : 0;
  return Math.round((score / n) * 1000) / 1000;
}

// Reference runs are deterministic for a graph, test case and seed, so each warm server instance runs
// them once; only the learner's own design is simulated per grade.
const refRuns = new Map<string, number[]>();
function cachedRuns(sim: SimEngine, graph: DesignGraph, tc: TestCase): number[] {
  const key = resultKey(graph, tc, tc.seed);
  let runs = refRuns.get(key);
  if (!runs) refRuns.set(key, (runs = p99Runs(sim, graph, tc)));
  return runs;
}

export function referenceShares(sim: SimEngine, scenario: ScenarioPublic, graph: DesignGraph): { id: string; youBeatShare: number }[] {
  const tc = scenario.testCases[0];
  const mine = p99Runs(sim, graph, tc);
  return [...scenario.referenceSolutions]
    .sort((a, b) => a.rank - b.rank)
    .map((ref) => ({ id: ref.id, youBeatShare: beatShare(mine, cachedRuns(sim, ref.graph, tc)) }));
}
