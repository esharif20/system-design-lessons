import { describe, expect, it } from "vitest";
import { DesignGraph } from "@/src/contracts";
import { cacheAside, readThrough } from "./__fixtures__/graphs";
import { buildModel, computeFlows, groupsFor, SECONDS_PER_MONTH, monthlyCost } from "./model";

const reads = [{ name: "read", kind: "read" as const, rate: 100 }];

describe("model", () => {
  it("splits database units into leaders and followers", () => {
    const g = DesignGraph.parse({ version: 1, nodes: [{ id: "db", type: "database", profile: "postgres", params: { replicas: 3, shards: 2 } }], edges: [] });
    const n = buildModel(g).nodes.get("db")!;
    expect(n.units).toBe(6);
    expect(n.classes).toEqual([
      { first: 0, count: 2, readShare: 1 / 3, writeShare: 1 },
      { first: 2, count: 4, readShare: 2 / 3, writeShare: 0 },
    ]);
    expect(n.servers).toBe(8);
    expect(n.usdPerMonth).toBe(6 * 250);
  });
  it("prices a database by its size: twice the connections need twice the vCPUs, at twice the price", () => {
    const usd = (profile: string, params: Record<string, number>) =>
      buildModel(DesignGraph.parse({ version: 1, nodes: [{ id: "db", type: "database", profile, params }], edges: [] })).nodes.get("db")!.usdPerMonth;
    expect(usd("postgres", {})).toBe(250);
    expect(usd("postgres", { concurrency: 16 })).toBe(500);
    expect(usd("mysql", { concurrency: 12 })).toBe(375);
    expect(usd("cassandra", { concurrency: 16 })).toBe(300); // its own default
    expect(usd("cassandra", { concurrency: 32 })).toBe(600);
    expect(usd("postgres", { concurrency: 32, replicas: 2, shards: 3 })).toBe(6 * 1000); // every copy is that size
    expect(usd("postgres", { concurrency: 2 })).toBe(250); // the catalogue's is the smallest size it prices
    expect(usd("generic", { concurrency: 64 })).toBe(0);
  });
  it("sends only misses past a cache, read-through or cache-aside", () => {
    for (const g of [readThrough(0.9), cacheAside(0.9)]) {
      const f = computeFlows(buildModel(g), reads);
      expect(f.calls.get("cache")!.read).toBeCloseTo(100, 9);
      expect(f.calls.get("db")!.read).toBeCloseTo(10, 9);
    }
    const writes = computeFlows(buildModel(cacheAside(0.9)), [{ name: "w", kind: "write", rate: 50 }]);
    expect(writes.calls.get("db")!.write).toBeCloseTo(50, 9);
  });
  it("multiplies by fanout and filters edges by operation", () => {
    const g = DesignGraph.parse({
      version: 1,
      nodes: [
        { id: "c", type: "client", profile: "browser" },
        { id: "a", type: "app_server", profile: "generic" },
        { id: "b", type: "app_server", profile: "generic" },
      ],
      edges: [
        { id: "e1", from: "c", to: "a", ops: ["read"] },
        { id: "e2", from: "a", to: "b", fanout: 3, order: 1 },
        { id: "e3", from: "c", to: "b", ops: ["write"] },
      ],
    });
    const m = buildModel(g);
    const f = computeFlows(m, [...reads, { name: "write", kind: "write", rate: 20 }]);
    expect(f.calls.get("b")!.read).toBe(300);
    expect(f.calls.get("b")!.write).toBe(20);
    expect(groupsFor(m, "c", "read").flat().map((e) => e.id)).toEqual(["e1"]);
  });
  it("warns about unconnected nodes and bad edges", () => {
    const g = DesignGraph.parse({
      version: 1,
      nodes: [
        { id: "c", type: "client", profile: "browser" },
        { id: "a", type: "app_server", profile: "generic" },
        { id: "lonely", type: "cache", profile: "redis" },
      ],
      edges: [
        { id: "e1", from: "c", to: "a" },
        { id: "bad", from: "a", to: "nowhere" },
        { id: "back", from: "a", to: "c" },
        { id: "m", from: "c", to: "a", missOf: "e1" },
      ],
    });
    const w = buildModel(g).warnings;
    expect(w).toContain("unconnected: lonely");
    expect(w).toContain("ignored edge bad: unknown node");
    expect(w).toContain("ignored edge back: into a client");
    expect(w.some((x) => x.startsWith("ignored missOf on edge m"))).toBe(true);
  });
  it("prices instances and per-call charges", () => {
    const g = DesignGraph.parse({
      version: 1,
      nodes: [
        { id: "c", type: "client", profile: "browser" },
        { id: "llm", type: "llm_call", profile: "claude_haiku", params: { inputTokens: 1000, outputTokens: 100 } },
      ],
      edges: [{ id: "e", from: "c", to: "llm" }],
    });
    const m = buildModel(g);
    const n = m.nodes.get("llm")!;
    expect(n.usdPerCall).toBeCloseTo((1000 * 1 + 100 * 5) / 1e6, 12);
    expect(n.readMs).toBeCloseTo(600 + (100 / 150) * 1000, 9);
    expect(monthlyCost(m, computeFlows(m, [{ name: "r", kind: "read", rate: 1 }]))).toBeCloseTo(n.usdPerCall * SECONDS_PER_MONTH, 6);
  });
});
