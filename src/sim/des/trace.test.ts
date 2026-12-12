import { describe, expect, it } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { cacheAside, load, mmc, readThrough, withQueue } from "../__fixtures__/graphs";
import { simulate, simulateRaw, type RequestTrace } from "./index";

const sum = (t: RequestTrace) => t.hops.reduce((s, h) => s + h.waitMs + h.workMs + h.travelMs, 0);

// Sequence, parallel calls, fanout, an async call, network trips and a CDN's origin trip together.
const busy = DesignGraph.parse({
  version: 1,
  nodes: [
    { id: "c", type: "client", profile: "browser" },
    { id: "cdn", type: "cdn", profile: "cloudfront", params: { hitRate: 0.5 } },
    { id: "a", type: "app_server", profile: "generic", params: { serviceMs: 3, concurrency: 1 } },
    { id: "b", type: "app_server", profile: "generic", params: { serviceMs: 6, concurrency: 2 } },
    { id: "d", type: "database", profile: "postgres" },
    { id: "log", type: "app_server", profile: "generic", params: { serviceMs: 50, concurrency: 64 } },
  ],
  edges: [
    { id: "e0", from: "c", to: "cdn", protocol: "http1_json" },
    { id: "e1", from: "cdn", to: "a", protocol: "http1_json" },
    { id: "e2", from: "a", to: "b", protocol: "grpc", order: 0, fanout: 2 },
    { id: "e3", from: "a", to: "d", protocol: "http1_json", order: 0 },
    { id: "e4", from: "a", to: "d", protocol: "http1_json", order: 1 },
    { id: "e5", from: "a", to: "log", protocol: "http1_json", order: 1, async: true },
  ],
});

describe("opts.trace", () => {
  const designs = { one: mmc(1, 10), readThrough: readThrough(0.9), cacheAside: cacheAside(0.9), queue: withQueue(4), busy };

  it.each(Object.entries(designs))("%s: the hops of each sampled request add up to its total within 1 ms", (_name, g) => {
    const { trace } = simulateRaw(g, load(80, 200, 20), { trace: true }); // raw: the bench fixtures end at an app server
    expect(trace!.map((t) => t.kind)).toEqual(["fast", "median", "p99"]);
    for (const t of trace!) {
      expect(t.hops.length).toBeGreaterThan(0);
      expect(Math.abs(sum(t) - t.totalMs)).toBeLessThan(1);
    }
  });

  it.each(Object.entries(designs))("%s: the rest of the result is the same with it on, off or absent", (_name, g) => {
    const tc = load(80, 200, 20);
    const { trace, ...rest } = simulate(g, tc, { trace: true });
    expect(trace).toBeDefined();
    expect(rest).toEqual(simulate(g, tc));
    expect(simulate(g, tc)).not.toHaveProperty("trace");
    expect(simulate(g, tc, { trace: false })).toEqual(simulate(g, tc));
  });

  it("picks requests near the median and the p99 the result reports", () => {
    const r = simulateRaw(mmc(1, 10), load(80, 500, 50), { trace: true });
    const [fast, median, p99] = r.trace!;
    expect(fast.totalMs).toBeLessThan(median.totalMs);
    expect(Math.abs(median.totalMs / r.ops.read.p50Ms - 1)).toBeLessThan(0.05);
    expect(Math.abs(p99.totalMs / r.ops.read.p99Ms - 1)).toBeLessThan(0.15);
    expect(p99.hops[0].waitMs).toBeGreaterThan(p99.hops[0].workMs); // at 80% busy the slow ones queue
  });

  it("follows the slowest parallel call, skips async calls and stops at a queue", () => {
    const slow = simulate(busy, load(80, 200, 20), { trace: true }).trace!.find((t) => t.kind === "p99")!;
    expect(slow.hops.map((h) => h.nodeId)).not.toContain("log");
    expect(slow.hops.find((h) => h.nodeId === "cdn")).toMatchObject({ cache: "miss" });
    expect(slow.hops.some((h) => h.alongside === 2)).toBe(true);
    const queued = simulateRaw(withQueue(4), load(80, 200, 20), { trace: true }).trace!;
    expect(queued[1].hops.map((h) => h.nodeId)).toEqual(["app", "q"]);
  });

  it("traces the operation with the slowest p99, and nothing when no request is served", () => {
    const g = readThrough(0.9);
    const tc = TestCase.parse({ ...load(80, 200, 20), load: { rps: 80, durationS: 200, warmupS: 20, operations: [{ name: "read", share: 0.9, kind: "read" }, { name: "write", share: 0.1, kind: "write" }] } });
    const r = simulate(g, tc, { trace: true });
    const worst = Object.entries(r.ops).sort((a, b) => b[1].p99Ms - a[1].p99Ms)[0][0];
    expect(r.trace!.every((t) => t.op === worst)).toBe(true);
    // Writes are the slowest but reach no store; the reads were answered, so a read is followed.
    const half = DesignGraph.parse({
      ...g,
      nodes: [...g.nodes, { id: "slow", type: "app_server", profile: "generic", params: { serviceMs: 500, concurrency: 64 } }],
      edges: [...g.edges.map((e) => (e.id === "e2" ? { ...e, ops: ["read"] } : e)), { id: "w", from: "app", to: "slow", protocol: "inproc", ops: ["write"] }],
    });
    const partly = simulate(half, tc, { trace: true });
    expect(partly.ops.write.errorRate).toBe(1);
    expect(partly.trace!.map((t) => t.op)).toEqual(["read", "read", "read"]);
    const down = { ...load(80, 20, 0), failures: [{ nodeId: "app", atS: 0, durationS: 1000, kind: "down" as const }] };
    expect(simulateRaw(mmc(1, 10), down, { trace: true }).trace).toEqual([]);
    expect(simulate(mmc(1, 10), load(80, 20, 0), { trace: true }).trace).toEqual([]); // nothing there can answer a read
  });
});
