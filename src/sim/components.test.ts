// The GH-37 component types, end to end through both engines: CDN, object store, search index,
// API gateway, worker pool and rate limiter.
import { describe, expect, it } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { analyse, analyseRaw } from "./analytical";
import { getProfile } from "./catalogue";
import { simulate, simulateRaw } from "./des";
import { SECONDS_PER_MONTH } from "./model";
import { validateSimResult } from "./validate";

type N = { id: string; type: string; profile?: string; params?: Record<string, number> };
const graph = (nodes: N[], edges: [string, string, Record<string, unknown>?][]): DesignGraph =>
  DesignGraph.parse({
    version: 1,
    nodes: [{ id: "client", type: "client", profile: "browser" }, ...nodes.map((n) => ({ profile: "generic", ...n }))],
    edges: edges.map(([from, to, extra], i) => ({ id: `e${i}`, from, to, protocol: "inproc", ...extra })),
  });
const mix = (rps: number, writeShare = 0, durationS = 60, seed = 1): TestCase =>
  TestCase.parse({
    id: "tc",
    label: "t",
    seed,
    load: {
      rps,
      durationS,
      warmupS: durationS / 10,
      operations: writeShare > 0
        ? [{ name: "read", share: 1 - writeShare, kind: "read" }, { name: "write", share: writeShare, kind: "write" }]
        : [{ name: "read", share: 1, kind: "read" }],
    },
  });
const node = (r: ReturnType<typeof analyse>, id: string) => r.nodes.find((n) => n.id === id)!;

describe("cdn", () => {
  const g = graph(
    [
      { id: "cdn", type: "cdn", profile: "cloudfront", params: { hitRate: 0.9 } },
      { id: "origin", type: "app_server", params: { concurrency: 8, serviceMs: 5 } },
    ],
    [["client", "cdn"], ["cdn", "origin"]],
  );
  it("answers hits at the edge and sends only misses to the origin, paying the origin trip", () => {
    const r = analyse(g, mix(1000));
    expect(node(r, "origin").throughputRps).toBeCloseTo(100, 6); // 10% of 1,000 reads miss
    const penalty = getProfile("cdn", "cloudfront").missPenaltyMs!.typical;
    expect(r.ops.read.p50Ms).toBeLessThan(5); // most requests are an edge hit
    expect(r.ops.read.p99Ms).toBeGreaterThan(penalty); // the slow tail is the misses
    validateSimResult(r);
  });
  it("the DES agrees with the analytical mean within 10%", () => {
    const a = analyse(g, mix(500));
    const d = simulate(g, mix(500, 0, 40));
    expect(Math.abs(d.ops.read.meanMs / a.ops.read.meanMs - 1)).toBeLessThan(0.1);
    expect(Math.abs(node(d, "origin").throughputRps / 50 - 1)).toBeLessThan(0.1);
  });
  it("is priced per request", () => {
    const r = analyse(g, mix(1000));
    const perCall = getProfile("cdn", "cloudfront").usdPerCall.typical;
    expect(r.monthlyCostUsd).toBeCloseTo((1000 / 3) * perCall * SECONDS_PER_MONTH, 0);
  });
});

describe("object store", () => {
  const g = (storedGb?: number) => graph([{ id: "blob", type: "object_store", profile: "s3", params: storedGb === undefined ? {} : { storedGb } }], [["client", "blob"]]);
  it("takes thousands of requests a second without queueing", () => {
    const r = analyse(g(), mix(5000));
    expect(node(r, "blob").utilisation).toBeLessThan(0.1);
    expect(r.ops.read.p50Ms).toBeGreaterThan(50); // per-request latency, not queueing
    expect(r.warnings.some((w) => w.startsWith("saturated"))).toBe(false);
  });
  it("prices storage per GB and writes above reads", () => {
    const p = getProfile("object_store", "s3");
    const store = analyse(g(1000), mix(1)).monthlyCostUsd - analyse(g(0), mix(1)).monthlyCostUsd;
    expect(store).toBeCloseTo(1000 * p.usdPerGbMonth!.typical, 2);
    const reads = analyse(g(0), mix(100)).monthlyCostUsd;
    const writes = analyse(g(0), mix(100, 1)).monthlyCostUsd;
    expect(writes / reads).toBeCloseTo(p.usdPerWriteCall!.typical / p.usdPerCall.typical, 2);
  });
});

describe("search index", () => {
  const g = graph([{ id: "search", type: "search_index", profile: "elasticsearch" }], [["client", "search"]]);
  it("answers queries in its query time and notes the refresh lag once writes reach it", () => {
    const reads = analyse(g, mix(50));
    expect(reads.ops.read.p50Ms).toBeGreaterThan(5);
    expect(reads.warnings.some((w) => w.startsWith("index lag"))).toBe(false);
    const both = analyse(g, mix(50, 0.2));
    expect(both.warnings).toContain("index lag: writes to search become searchable after about 1000 ms");
    expect(simulate(g, mix(50, 0.2, 20)).warnings).toContain("index lag: writes to search become searchable after about 1000 ms");
  });
  it("spreads load over its shards", () => {
    const one = graph([{ id: "search", type: "search_index", params: { serviceMs: 10, concurrency: 4 } }], [["client", "search"]]);
    const four = graph([{ id: "search", type: "search_index", params: { serviceMs: 10, concurrency: 4, shards: 4 } }], [["client", "search"]]);
    expect(node(analyse(one, mix(300)), "search").utilisation).toBeCloseTo(0.75, 6);
    expect(node(analyse(four, mix(300)), "search").utilisation).toBeCloseTo(0.1875, 6);
  });
});

describe("api gateway", () => {
  it("adds its overhead in front of the app and is priced per request", () => {
    const direct = graph([{ id: "app", type: "app_server", params: { concurrency: 64, serviceMs: 5 } }], [["client", "app"]]);
    const gated = graph(
      [{ id: "gw", type: "api_gateway", profile: "aws_api_gateway" }, { id: "app", type: "app_server", params: { concurrency: 64, serviceMs: 5 } }],
      [["client", "gw"], ["gw", "app"]],
    );
    const a = analyse(direct, mix(200));
    const b = analyse(gated, mix(200));
    const p = getProfile("api_gateway", "aws_api_gateway");
    expect(b.ops.read.meanMs - a.ops.read.meanMs).toBeCloseTo(p.readMs.typical, 0);
    expect(b.monthlyCostUsd - a.monthlyCostUsd).toBeCloseTo((200 / 3) * p.usdPerCall.typical * SECONDS_PER_MONTH, 0);
  });
});

describe("worker", () => {
  const withWorker = (type: "worker" | "app_server", concurrency: number) =>
    graph(
      [
        { id: "app", type: "app_server", params: { concurrency: 8, serviceMs: 2 } },
        { id: "q", type: "queue", params: { serviceMs: 0.5, consumers: 4 } },
        { id: "w", type, params: { concurrency, serviceMs: 20 } },
      ],
      [["client", "app"], ["app", "q"], ["q", "w"]],
    );
  it("drains a queue like the app server it is modelled on", () => {
    const a = analyse(withWorker("worker", 4), mix(100));
    const b = analyse(withWorker("app_server", 4), mix(100));
    expect(a.queueLagMs).toEqual(b.queueLagMs);
    expect(node(a, "w").utilisation).toBeCloseTo(0.5, 6);
  });
  it("a backlog shows as queue lag when the pool is too small, and drains with more workers", () => {
    const small = simulate(withWorker("worker", 2), mix(100, 0, 20));
    const big = simulate(withWorker("worker", 8), mix(100, 0, 20));
    expect(small.queueLagMs!.p99Ms).toBeGreaterThan(big.queueLagMs!.p99Ms * 5);
    expect(small.ops.read.p99Ms).toBeLessThan(50); // the request returns after enqueue either way
  });
});

describe("rate limiter", () => {
  // These graphs end at an app server: the raw engine shows the queueing, apart from the served-by rule.
  const g = (rps: number) =>
    graph(
      [{ id: "rl", type: "rate_limiter", params: { rps } }, { id: "app", type: "app_server", params: { concurrency: 4, serviceMs: 10 } }],
      [["client", "rl"], ["rl", "app"]],
    );
  it("lets everything through under its limit", () => {
    const r = analyseRaw(g(300), mix(200));
    expect(r.ops.read.errorRate).toBe(0);
    expect(node(r, "app").throughputRps).toBeCloseTo(200, 6);
    expect(r.warnings.some((w) => w.startsWith("rate limited"))).toBe(false);
  });
  it("turns the excess away as errors, so the service behind it never saturates", () => {
    const r = analyseRaw(g(300), mix(600));
    expect(r.ops.read.errorRate).toBeCloseTo(0.5, 6);
    expect(node(r, "app").throughputRps).toBeCloseTo(300, 6);
    expect(node(r, "app").utilisation).toBeCloseTo(0.75, 6);
    expect(r.warnings).toContain("rate limited: rl rejects 50% (offered 600 req/s over a limit of 300)");
    expect(r.warnings.some((w) => w.startsWith("saturated"))).toBe(false);
  });
  it("the DES rejects about the same share at once, and the accepted requests stay fast", () => {
    const d = simulateRaw(g(300), mix(600, 0, 30));
    expect(Math.abs(d.ops.read.errorRate - 0.5)).toBeLessThan(0.03);
    expect(Math.abs(node(d, "app").throughputRps / 300 - 1)).toBeLessThan(0.05);
    expect(d.ops.read.p99Ms).toBeLessThan(200); // without the limiter this app would be at 150% and unbounded
    expect(d.warnings.some((w) => w.startsWith("rate limited: rl rejects"))).toBe(true);
    validateSimResult(d);
  });
  it("limits all operations together", () => {
    const r = analyseRaw(g(300), mix(600, 0.5));
    expect(r.ops.read.errorRate).toBeCloseTo(0.5, 6);
    expect(r.ops.write.errorRate).toBeCloseTo(0.5, 6);
  });
});
