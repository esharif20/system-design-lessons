// The traced run: the same seeded simulation, once more with its request paths kept. Asked for only
// when someone follows a request, so ordinary runs do no extra work.
import type { DesignGraph, TestCase } from "@/src/contracts";
import { simulate, type RequestTrace } from "@/src/sim/des";

export type TraceRequest = { graph: DesignGraph; testCase: TestCase; maxRequests: number };
export type TraceResponse = { trace: RequestTrace[] } | { error: string };

export function traceRun({ graph, testCase, maxRequests }: TraceRequest): TraceResponse {
  try {
    return { trace: simulate(graph, testCase, { maxRequests, trace: true }).trace ?? [] };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "The run failed." };
  }
}
