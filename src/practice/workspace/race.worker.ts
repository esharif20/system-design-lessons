// The approach race: each reference design run once on the main test case with its seed, the same
// run the learner's design gets in feedback, so the plot compares like with like.
import type { Problem } from "@/src/contracts";
import { run } from "@/src/problems/feedback";
import { variant } from "@/src/problems/variant";
import { engine } from "@/src/sim";
import { racePoint, type RacePoint } from "./racePoints";

export type RaceRequest = { problem: Problem; values?: Record<string, number> };
export type RaceResponse = { points: RacePoint[] } | { error: string };

self.onmessage = (e: MessageEvent<RaceRequest>) => {
  const { problem, values } = e.data;
  try {
    const tc = variant(problem, values).testCases[0];
    const points = problem.approaches.filter((a) => a.graph).map((a) => racePoint(a.id, a.title, run(engine, a.graph!, tc)));
    self.postMessage({ points } satisfies RaceResponse);
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : "The approaches could not be run." } satisfies RaceResponse);
  }
};
