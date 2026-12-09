// Thin Web Worker wrapper. Message in: { kind, graph, testCase, opts } (for "compare", `graph` is the
// list of designs); message out: the result, or { error }. Results are cached in memory by
// resultKey, so re-running an unchanged design with the same seed is instant.
import { resultKey, type CompareResult, type DesignGraph, type SimResult, type TestCase } from "@/src/contracts";
import { engine } from "./index";

export type WorkerRequest =
  | { kind: "analyse"; graph: DesignGraph; testCase: TestCase; opts?: undefined }
  | { kind: "simulate"; graph: DesignGraph; testCase: TestCase; opts?: { seed?: number; maxRequests?: number } }
  | { kind: "monte_carlo"; graph: DesignGraph; testCase: TestCase; opts: { seed?: number; runs: number; maxRequests?: number } }
  | { kind: "compare"; graph: { id: string; graph: DesignGraph }[]; testCase: TestCase; opts: { seed?: number; runs: number } };
export type WorkerResponse = SimResult | CompareResult | { error: string };

const CACHE_LIMIT = 64;

export function createHandler(eng = engine) {
  const cache = new Map<string, SimResult | CompareResult>();
  return (msg: WorkerRequest): WorkerResponse => {
    try {
      const seed = msg.opts?.seed ?? msg.testCase.seed;
      const graphPart = msg.kind === "compare" ? { version: 1, nodes: [], edges: [] } : msg.graph;
      const extra = msg.kind === "compare" ? JSON.stringify(msg.graph.map((d) => [d.id, resultKey(d.graph, null, 0)])) : "";
      const key = `${msg.kind}:${resultKey(graphPart, { testCase: msg.testCase, opts: msg.opts ?? null, extra }, seed)}`;
      const hit = cache.get(key);
      if (hit) {
        cache.delete(key); // refresh its place: the oldest entry is evicted first
        cache.set(key, hit);
        return hit;
      }
      const result =
        msg.kind === "analyse"
          ? eng.analyse(msg.graph, msg.testCase)
          : msg.kind === "simulate"
            ? eng.simulate(msg.graph, msg.testCase, msg.opts)
            : msg.kind === "monte_carlo"
              ? eng.monteCarlo(msg.graph, msg.testCase, msg.opts)
              : eng.compareDesigns(msg.graph, msg.testCase, msg.opts);
      cache.set(key, result);
      if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
      return result;
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  };
}

// Attach only inside a Worker; importing this module elsewhere (tests, Node) has no side effects.
type WorkerScope = { onmessage: ((e: { data: WorkerRequest }) => void) | null; postMessage: (m: WorkerResponse) => void };
const scope = globalThis as unknown as Partial<WorkerScope> & { WorkerGlobalScope?: unknown };
if (typeof scope.WorkerGlobalScope !== "undefined" && typeof scope.postMessage === "function") {
  const handle = createHandler();
  scope.onmessage = (e) => scope.postMessage!(handle(e.data));
}
