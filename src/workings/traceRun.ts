// The traced run: the same seeded simulation, once more with its request paths kept. Asked for only
// when someone follows a request, so ordinary runs do no extra work.
import type { DesignGraph, TestCase } from "@/src/contracts";
import type { SimResult } from "@/src/contracts";
import { simulate, type RequestTrace } from "@/src/sim/des";
import { runSeed, samplePick } from "@/src/sim/montecarlo";

// `varied`: one of many runs whose service times were drawn from the catalogue's ranges, with `seed`.
export type Run = { seed: number; varied: boolean };
export type TraceRequest = { graph: DesignGraph; testCase: TestCase; maxRequests: number } & Run;
export type TraceResponse = { trace: RequestTrace[] } | { error: string };

// The run behind the results on screen. Results from many runs show medians, so it is the run whose
// slowest operation came nearest its median p99.
export function runOf(result: SimResult): Run {
  if (!result.samples) return { seed: result.seed, varied: false };
  const served = Object.entries(result.ops).filter(([, o]) => o.errorRate < 1).sort((a, b) => b[1].p99Ms - a[1].p99Ms)[0];
  const p99s = (served && result.samples[`${served[0]}.p99Ms`]) ?? [];
  const off = p99s.map((v) => Math.abs(v - served[1].p99Ms));
  return { seed: runSeed(result.seed, Math.max(0, off.indexOf(Math.min(...off)))), varied: true };
}

export function traceRun({ graph, testCase, maxRequests, seed, varied }: TraceRequest): TraceResponse {
  try {
    return { trace: simulate(graph, testCase, { seed, maxRequests, trace: true }, varied ? samplePick(seed) : undefined).trace ?? [] };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "The run failed." };
  }
}
