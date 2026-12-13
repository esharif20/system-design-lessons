import { getProfile } from "./catalogue";
import { describe, expect, it } from "vitest";
import { DesignGraph } from "@/src/contracts";
import { cacheAside, gateCase, load, mmc, readThrough, withQueue } from "./__fixtures__/graphs";
import { analyse, analyseRaw } from "./analytical";
import { erlangC, mmcResponseQuantile } from "./queueing";
import { validateSimResult } from "./validate";

const within = (actual: number, expected: number, tol: number) => expect(Math.abs(actual / expected - 1)).toBeLessThan(tol);

describe("analyse", () => {
  it("M/M/1 (lambda 80, serviceMs 10): mean 50 ms, p99 230.3 ms within 1%", () => {
    const r = analyse(mmc(1, 10), gateCase());
    within(r.ops.read.meanMs, 50, 0.01);
    within(r.ops.read.p99Ms, 50 * Math.log(100), 0.01);
    within(r.ops.read.p50Ms, 50 * Math.log(2), 0.01);
    expect(r.nodes.find((n) => n.id === "app")).toMatchObject({ utilisation: 0.8, throughputRps: 80, bottleneck: true });
    validateSimResult(r);
  });
  it("M/M/4 (lambda 80, serviceMs 40) matches Erlang C within 1%", () => {
    const r = analyse(mmc(4, 40), gateCase());
    const expected = 40 + (erlangC(4, 3.2) / (100 - 80)) * 1000;
    within(r.ops.read.meanMs, expected, 0.01);
    within(r.ops.read.p99Ms, mmcResponseQuantile(80, 40, 4, 0.99), 0.01);
    expect(r.nodes[1].utilisation).toBeCloseTo(0.8, 9);
  });
  it("adds tandem queues and Little's law holds", () => {
    const g = DesignGraph.parse({
      version: 1,
      nodes: [
        { id: "c", type: "client", profile: "browser" },
        { id: "a", type: "app_server", profile: "generic", params: { serviceMs: 5 } },
        { id: "b", type: "app_server", profile: "generic", params: { serviceMs: 10 } },
      ],
      edges: [
        { id: "e1", from: "c", to: "a", protocol: "inproc" },
        { id: "e2", from: "a", to: "b", protocol: "inproc" },
      ],
    });
    const r = analyse(g, load(50, 100, 0));
    within(r.ops.read.meanMs, 5 / (1 - 0.25) + 10 / (1 - 0.5), 0.01);
    // Exponential sojourn times with rates 150/s and 50/s: hypoexponential p99.
    const tail = (t: number) => (150 * Math.exp(-50 * t) - 50 * Math.exp(-150 * t)) / 100;
    let lo = 0, hi = 1;
    for (let i = 0; i < 100; i++) {
      const mid = (lo + hi) / 2;
      if (tail(mid) > 0.01) lo = mid;
      else hi = mid;
    }
    within(r.ops.read.p99Ms, lo * 1000, 0.01);
    expect(r.nodes.find((n) => n.bottleneck)!.id).toBe("b");
  });
  it("warns and marks the bottleneck when saturated", () => {
    const r = analyseRaw(mmc(1, 10), load(120, 100, 10));
    expect(r.warnings).toContain("saturated: app");
    expect(r.nodes.find((n) => n.id === "app")).toMatchObject({ bottleneck: true });
    expect(r.nodes[1].utilisation).toBeCloseTo(1.2, 9);
    within(r.ops.read.throughputRps, 100, 0.001); // bottleneck law: capacity 1 / 10 ms
    validateSimResult(r);
  });
  it("only the miss share reaches the database", () => {
    for (const g of [readThrough(0.9), cacheAside(0.9)]) {
      const r = analyse(g, load(1000, 10, 0));
      expect(r.nodes.find((n) => n.id === "db")!.throughputRps).toBeCloseTo(100, 6);
      // app 1 ms (no queueing at 1 Erlang on 64 workers) + cache M/M/1 at rho 0.5 (1 ms) + 10% of 5 ms
      within(r.ops.read.meanMs, 1 + 1 + 0.1 * 5, 0.01);
    }
  });
  it("adds protocol round trips but not for inproc", () => {
    const g = mmc(1, 10);
    const http = { ...g, edges: [{ ...g.edges[0], protocol: "http1_json" as const }] };
    const r = analyse(http, load(1, 10, 0));
    expect(r.ops.read.meanMs - analyse(g, load(1, 10, 0)).ops.read.meanMs).toBeCloseTo(1, 1);
  });
  it("reports queue lag apart from request latency", () => {
    const r = analyse(withQueue(4), load(50, 100, 0));
    expect(r.queueLagMs).toBeDefined();
    expect(r.queueLagMs!.p50Ms).toBeGreaterThan(10);
    expect(r.ops.read.meanMs).toBeLessThan(5);
    validateSimResult(r);
  });
  it("prices the design", () => {
    const g = DesignGraph.parse({
      version: 1,
      nodes: [
        { id: "c", type: "client", profile: "browser" },
        { id: "app", type: "app_server", profile: "go", params: { instances: 2 } },
        { id: "db", type: "database", profile: "postgres", params: { replicas: 2 } },
      ],
      edges: [
        { id: "e1", from: "c", to: "app" },
        { id: "e2", from: "app", to: "db", protocol: "grpc" },
      ],
    });
    const r = analyse(g, load(100, 60, 0));
    expect(r.monthlyCostUsd).toBeCloseTo(2 * getProfile("app_server", "go").usdPerInstanceMonth.typical + 2 * (getProfile("database", "postgres").usdPerInstanceMonth.typical + 100 * 0.133), 1);
    validateSimResult(r);
  });
});
