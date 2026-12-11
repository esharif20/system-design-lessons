import { describe, expect, it } from "vitest";
import type { DesignGraph, GraphNode } from "@/src/contracts";
import { loadProblem } from "@/src/problems/load";
import { analyse } from "@/src/sim";
import { isMeasured, labInput, markMeasured, modelHitRate, useMeasured } from "./measured";

const cache = (params: Record<string, number> = {}): GraphNode => ({ id: "c", type: "cache", profile: "generic", params }) as GraphNode;
const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("Use measured", () => {
  it("reads the model's rate from the node, else the profile", () => {
    expect(modelHitRate(cache({ hitRate: 0.6 }))).toBe(0.6);
    expect(modelHitRate(cache())).toBeGreaterThan(0);
  });

  it("builds the run from the problem's traffic and the node's size", () => {
    const traffic = { keyspace: 100_000, skew: 1, shiftEvery: 50_000 };
    expect(labInput(traffic, cache())).toMatchObject({ capacity: 10_000, policy: "lru", keyspace: 100_000, shiftEvery: 50_000 });
    expect(labInput(traffic, cache({ capacityKeys: 2_000 }), 3, { policy: "lfu" })).toMatchObject({ capacity: 2_000, policy: "lfu", seed: 3 });
    expect(labInput({ keyspace: 50, skew: 1 }, cache({ capacityKeys: 900 })).capacity).toBe(50);
  });

  it("writes the measured rate and size, keeps other params, and is labelled until edited", () => {
    const params = useMeasured({ instances: 2, hitRate: 0.9 }, { capacity: 5_000 }, 0.73861);
    expect(params).toEqual({ instances: 2, hitRate: 0.739, capacityKeys: 5_000 });
    const store = memory();
    markMeasured(store, "problem:x", "c", 0.73861);
    expect(isMeasured(store, "problem:x", cache(params))).toBe(true);
    expect(isMeasured(store, "problem:x", cache({ ...params, hitRate: 0.8 }))).toBe(false);
    expect(isMeasured(store, "problem:y", cache(params))).toBe(false);
  });

  // The measured rate reaches the simulator only through hitRate: a cache that hits less sends more
  // reads to the database, and the size field alone changes nothing.
  it("feeds the next simulator run, and the new fields alone change nothing", () => {
    const problem = loadProblem("one-database-melts");
    const graph = problem.approaches.find((a) => a.id === "cache-aside")!.graph!;
    const withCache = (fn: (p: Record<string, number>) => Record<string, number>): DesignGraph => ({ ...graph, nodes: graph.nodes.map((n) => (n.type === "cache" ? { ...n, params: fn(n.params) } : n)) });
    const dbUtil = (g: DesignGraph) => analyse(g, problem.testCases[0]).nodes.find((n) => n.id === "db")!.utilisation;
    expect(dbUtil(withCache((p) => ({ ...p, capacityKeys: 10 })))).toBe(dbUtil(graph));
    expect(dbUtil(withCache((p) => useMeasured(p, { capacity: 10 }, 0.5)))).toBeGreaterThan(dbUtil(graph));
  });
});
