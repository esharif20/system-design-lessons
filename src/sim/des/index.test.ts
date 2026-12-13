import { describe, expect, it } from "vitest";
import { DesignGraph } from "@/src/contracts";
import { cacheAside, gateCase, load, mmc, readThrough, withQueue } from "../__fixtures__/graphs";
import { erlangC } from "../queueing";
import { validateSimResult } from "../validate";
import { simulate, simulateRaw } from "./index";

const within = (actual: number, expected: number, tol: number) => expect(Math.abs(actual / expected - 1)).toBeLessThan(tol);
const node = (r: ReturnType<typeof simulate>, id: string) => r.nodes.find((n) => n.id === id)!;

const chain = (edges: object[], nodes: object[] = []) =>
  DesignGraph.parse({
    version: 1,
    nodes: [
      { id: "c", type: "client", profile: "browser" },
      { id: "a", type: "app_server", profile: "generic", params: { serviceMs: 1, concurrency: 64 } },
      { id: "b", type: "app_server", profile: "generic", params: { serviceMs: 10, concurrency: 64 } },
      { id: "d", type: "app_server", profile: "generic", params: { serviceMs: 10, concurrency: 64 } },
      ...nodes,
    ],
    edges: [{ id: "e0", from: "c", to: "a", protocol: "inproc" }, ...edges],
  });

describe("simulate", () => {
  it("is deterministic for the same input and seed; opts.seed overrides the test case", () => {
    const tc = load(80, 100, 10);
    expect(simulate(mmc(1, 10), tc)).toEqual(simulate(mmc(1, 10), tc));
    expect(simulate(mmc(1, 10), tc, { seed: 2 }).ops.read.meanMs).not.toBe(simulate(mmc(1, 10), tc).ops.read.meanMs);
    expect(simulate(mmc(1, 10), tc, { seed: 2 })).toEqual(simulate(mmc(1, 10), { ...tc, seed: 2 }));
    expect(simulate(mmc(1, 10), tc, { seed: 2 }).seed).toBe(2);
  });

  it("M/M/1 (lambda 80, serviceMs 10, seed 1, 200k requests, 10% warm-up): mean within 5%, p99 within 10%", () => {
    const r = simulate(mmc(1, 10), gateCase());
    within(r.ops.read.count, 180_000, 0.01);
    within(r.ops.read.meanMs, 50, 0.05);
    within(r.ops.read.p99Ms, 230.2585, 0.1);
    within(node(r, "app").utilisation, 0.8, 0.02);
    expect(r.scaledDurationS).toBeUndefined();
    validateSimResult(r);
  });

  it("M/M/4 (lambda 80, serviceMs 40): mean within 5% of Erlang C", () => {
    const r = simulate(mmc(4, 40), gateCase());
    within(r.ops.read.meanMs, 40 + (erlangC(4, 3.2) / 20) * 1000, 0.05);
  });

  it("a cache with hitRate 0.9 sends about 10% of reads on, read-through or cache-aside", () => {
    for (const g of [readThrough(0.9), cacheAside(0.9)]) {
      const r = simulate(g, load(1000, 30, 0));
      const share = node(r, "db").throughputRps / node(r, "cache").throughputRps;
      expect(Math.abs(share - 0.1)).toBeLessThan(0.01);
    }
  });

  it("runs order groups in sequence and a group in parallel", () => {
    const tc = load(1, 2000, 0);
    const seq = simulate(chain([{ id: "x", from: "a", to: "b", protocol: "inproc", order: 0 }, { id: "y", from: "a", to: "d", protocol: "inproc", order: 1 }]), tc);
    const par = simulate(chain([{ id: "x", from: "a", to: "b", protocol: "inproc" }, { id: "y", from: "a", to: "d", protocol: "inproc" }]), tc);
    within(seq.ops.read.meanMs, 1 + 20, 0.08);
    within(par.ops.read.meanMs, 1 + 15, 0.08); // E[max of two exp(10)] = 15
  });

  it("waits for the slowest of a fanout", () => {
    const r = simulate(chain([{ id: "x", from: "a", to: "b", protocol: "inproc", fanout: 3 }]), load(1, 2000, 0));
    within(r.ops.read.meanMs, 1 + 10 * (1 + 1 / 2 + 1 / 3), 0.08);
    within(node(r, "b").throughputRps, 3, 0.08);
  });

  it("does not wait for async edges, but they still load the callee", () => {
    const r = simulate(chain([{ id: "x", from: "a", to: "b", protocol: "inproc", async: true }]), load(5, 400, 0));
    within(r.ops.read.meanMs, 1, 0.1);
    within(node(r, "b").throughputRps, 5, 0.1);
  });

  it("adds protocol round trips", () => {
    const g = mmc(1, 10);
    const http = DesignGraph.parse({ ...g, edges: [{ ...g.edges[0], protocol: "http1_json" }] });
    const diff = simulate(http, load(1, 2000, 0)).ops.read.meanMs - simulate(g, load(1, 2000, 0)).ops.read.meanMs;
    expect(diff).toBeCloseTo(1, 1); // same seed, same draws: only the wire differs
  });

  it("replies after enqueue and reports consumer time as queue lag", () => {
    const r = simulate(withQueue(4), load(50, 200, 20));
    expect(r.ops.read.meanMs).toBeLessThan(5);
    expect(r.queueLagMs!.p50Ms).toBeGreaterThan(10);
    within(node(r, "worker").throughputRps, 50, 0.1);
    validateSimResult(r);
    // One consumer at 50/s of 20 ms work is saturated: lag grows, utilisation above 1.
    const slow = simulate(withQueue(1), load(60, 100, 10));
    expect(slow.queueLagMs!.p99Ms).toBeGreaterThan(1000);
    expect(slow.warnings).toContain("saturated: q");
  });

  it("rejects beyond maxQueue", () => {
    const r = simulateRaw(mmc(1, 10, { maxQueue: 5 }), load(200, 200, 20));
    within(r.ops.read.errorRate, 0.5, 0.05); // capacity 100/s of 200/s offered
    within(r.ops.read.throughputRps, 100, 0.05);
    expect(r.warnings).toContain("saturated: app");
    expect(node(r, "app").bottleneck).toBe(true);
  });

  it("fails calls to a node that is down and slows a slow one", () => {
    const tc = load(20, 200, 0, { failures: [{ nodeId: "app", atS: 50, durationS: 50, kind: "down" }] });
    within(simulateRaw(mmc(1, 10), tc).ops.read.errorRate, 0.25, 0.1);
    const slow = load(20, 200, 0, { failures: [{ nodeId: "app", atS: 0, durationS: 200, kind: "slow", factor: 2 }] });
    within(simulateRaw(mmc(1, 10), slow).ops.read.meanMs, 20 / (1 - 0.4), 0.1);
  });

  it("applies bursts", () => {
    const r = simulate(mmc(8, 10), load(100, 100, 0, { burst: { atS: 40, durationS: 20, multiplier: 3 } }));
    within(r.ops.read.count, 100 * 100 + 200 * 20, 0.03);
  });

  it("shortens the run to the request budget and scales the timeline", () => {
    const tc = load(1000, 1000, 100, { failures: [{ nodeId: "app", atS: 500, durationS: 100, kind: "down" }] });
    const r = simulateRaw(mmc(64, 10), tc, { maxRequests: 20_000 });
    expect(r.scaledDurationS).toBe(20);
    expect(r.warnings.some((w) => w.startsWith("scaled:"))).toBe(true);
    expect(r.ops.read.count).toBeLessThanOrEqual(20_000);
    within(r.ops.read.errorRate, 0.1 / 0.9, 0.15); // the outage scaled with the window
    validateSimResult(r);
  });

  it("splits load over instances and database replicas", () => {
    const g = DesignGraph.parse({
      version: 1,
      nodes: [
        { id: "c", type: "client", profile: "browser" },
        { id: "db", type: "database", profile: "generic", params: { replicas: 4, serviceMs: 10 } },
      ],
      edges: [{ id: "e", from: "c", to: "db", protocol: "inproc" }],
    });
    // 160/s of reads over 4 copies: each M/M/1 at rho 0.4.
    const r = simulate(g, load(160, 500, 50));
    within(r.ops.read.meanMs, 10 / 0.6, 0.05);
    within(node(r, "db").utilisation, 0.4, 0.05);
  });

  it("prices the run like the analytical layer", () => {
    const g = DesignGraph.parse({
      version: 1,
      nodes: [
        { id: "c", type: "client", profile: "browser" },
        { id: "app", type: "app_server", profile: "node", params: { instances: 3 } },
      ],
      edges: [{ id: "e", from: "c", to: "app" }],
    });
    expect(simulate(g, load(10, 10, 0)).monthlyCostUsd).toBeCloseTo(3 * 0.0859 * 730, 1);
  });
});

describe("failures on a learner's board", () => {
  it("fall back to every node of the named type when the id is not on the board", () => {
    const g = DesignGraph.parse({
      version: 1,
      nodes: [{ id: "c", type: "client", profile: "browser" }, { id: "store_7", type: "database", profile: "generic", params: { serviceMs: 1 } }],
      edges: [{ id: "e", from: "c", to: "store_7", protocol: "inproc" }],
    });
    const down = (nodeType?: "database") => load(50, 100, 0, { failures: [{ nodeId: "db", ...(nodeType ? { nodeType } : {}), atS: 50, durationS: 50, kind: "down" }] });
    const missed = simulate(g, down());
    expect(missed.ops.read.errorRate).toBe(0);
    expect(missed.warnings).toContain("ignored failure: unknown node db");
    within(simulate(g, down("database")).ops.read.errorRate, 0.5, 0.1);
  });
});

describe("cache-aside fall-through and instance failures (GH-66)", () => {
  const dbShare = (r: ReturnType<typeof simulate>) => node(r, "db").throughputRps / r.ops.read.throughputRps;
  it("sends a cache-aside read to the store while the cache is down, and fails a read-through one", () => {
    const cacheDown = load(100, 200, 0, { failures: [{ nodeId: "cache", atS: 50, durationS: 100, kind: "down" }] });
    const aside = simulate(cacheAside(0.9), cacheDown);
    expect(aside.ops.read.errorRate).toBe(0);
    // Half the run with no cache: the database sees about 0.5 * 1 + 0.5 * 0.1 of the reads.
    within(dbShare(aside), 0.55, 0.1);
    within(simulate(readThrough(0.9), cacheDown).ops.read.errorRate, 0.5, 0.1);
  });

  it("does not fall through when the store behind the cache is down too", () => {
    const both = load(100, 200, 0, { failures: [{ nodeId: "cache", atS: 50, durationS: 100, kind: "down" }, { nodeId: "db", atS: 50, durationS: 100, kind: "down" }] });
    within(simulate(cacheAside(0.9), both).ops.read.errorRate, 0.5, 0.1);
  });

  it("keeps a node serving on its other instances when some go down", () => {
    const g = mmc(4, 10, { instances: 4 });
    const one = load(100, 200, 0, { failures: [{ nodeId: "app", atS: 50, durationS: 100, kind: "down", instances: 1 }] });
    const r = simulateRaw(g, one);
    expect(r.ops.read.errorRate).toBe(0);
    // Every instance down, or the count named at or above the node's: the whole node is down.
    within(simulateRaw(g, load(100, 200, 0, { failures: [{ nodeId: "app", atS: 50, durationS: 100, kind: "down", instances: 4 }] })).ops.read.errorRate, 0.5, 0.1);
    within(simulateRaw(mmc(4, 10), load(100, 200, 0, { failures: [{ nodeId: "app", atS: 50, durationS: 100, kind: "down", instances: 1 }] })).ops.read.errorRate, 0.5, 0.1);
  });

  it("loses a shard's requests while it is down, but moves a lost replica's reads to the others", () => {
    const db = (params: object) =>
      DesignGraph.parse({ version: 1, nodes: [{ id: "c", type: "client", profile: "browser" }, { id: "db", type: "database", profile: "generic", params: { serviceMs: 1, ...params } }], edges: [{ id: "e", from: "c", to: "db", protocol: "inproc" }] });
    const lose = load(100, 200, 0, { failures: [{ nodeId: "db", atS: 50, durationS: 100, kind: "down", instances: 1 }] });
    // 4 shards, one down for half the run: an eighth of requests fail.
    within(simulate(db({ shards: 4 }), lose).ops.read.errorRate, 1 / 8, 0.2);
    expect(simulate(db({ replicas: 4 }), lose).ops.read.errorRate).toBe(0);
  });

  it("serves reads from the leader when every follower is down", () => {
    const db = DesignGraph.parse({ version: 1, nodes: [{ id: "c", type: "client", profile: "browser" }, { id: "db", type: "database", profile: "generic", params: { serviceMs: 1, replicas: 2 } }], edges: [{ id: "e", from: "c", to: "db", protocol: "inproc" }] });
    const lose = (instances: number) => load(100, 200, 0, { failures: [{ nodeId: "db", atS: 50, durationS: 100, kind: "down", instances }] });
    expect(simulate(db, lose(1)).ops.read.errorRate).toBe(0);
    const three = { ...db, nodes: db.nodes.map((n) => (n.id === "db" ? { ...n, params: { serviceMs: 1, replicas: 3 } } : n)) };
    expect(simulate(three, lose(2)).ops.read.errorRate).toBe(0);
  });

  it("warns that a slow failure ignores instances", () => {
    const r = simulate(mmc(4, 10, { instances: 4 }), load(50, 20, 0, { failures: [{ nodeId: "app", atS: 5, durationS: 5, kind: "slow", factor: 2, instances: 1 }] }));
    expect(r.warnings.some((w) => w.includes("instances") && w.includes("slow"))).toBe(true);
  });

  it("stays deterministic for a seed", () => {
    expect(simulate(cacheAside(0.9), load(100, 50, 0))).toEqual(simulate(cacheAside(0.9), load(100, 50, 0)));
  });
});
