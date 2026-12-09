import { describe, expect, it } from "vitest";
import { DesignGraph } from "@/src/contracts";
import { load, mmc } from "./__fixtures__/graphs";
import { compareDesigns, monteCarlo } from "./montecarlo";
import { validateSimResult } from "./validate";

const twoTier = (instances: number) =>
  DesignGraph.parse({
    version: 1,
    nodes: [
      { id: "client", type: "client", profile: "browser" },
      { id: "app", type: "app_server", profile: "node", params: { instances } },
      { id: "db", type: "database", profile: "postgres" },
    ],
    edges: [
      { id: "e1", from: "client", to: "app" },
      { id: "e2", from: "app", to: "db", protocol: "grpc" },
    ],
  });

describe("monteCarlo", () => {
  it("gives the same bands for the same seed and different ones for another", () => {
    const tc = load(100, 60, 6);
    const a = monteCarlo(twoTier(2), tc, { runs: 10, maxRequests: 3000 });
    const b = monteCarlo(twoTier(2), tc, { runs: 10, maxRequests: 3000 });
    expect(a.bands).toEqual(b.bands);
    expect(monteCarlo(twoTier(2), tc, { runs: 10, maxRequests: 3000, seed: 9 }).bands).not.toEqual(a.bands);
    expect(a.method).toBe("monte_carlo");
    expect(a.samples!["read.p99Ms"]).toHaveLength(10);
    const p99 = a.bands!["read.p99Ms"];
    expect(p99.p5).toBeLessThanOrEqual(p99.p50);
    expect(p99.p50).toBeLessThanOrEqual(p99.p95);
    // Catalogue ranges are sampled, so cost varies between runs.
    expect(a.bands!.monthlyCostUsd.p95).toBeGreaterThan(a.bands!.monthlyCostUsd.p5);
    validateSimResult(a);
  });

  it("caps runs at the browser limit", () => {
    const r = monteCarlo(mmc(1, 10), load(10, 10, 0), { runs: 500, maxRequests: 50 });
    expect(r.samples!["read.p99Ms"]).toHaveLength(50);
    expect(r.warnings).toContain("runs capped at 50");
  });

  it("50 runs of 20k requests finish in under 5 s", () => {
    const t = performance.now();
    const r = monteCarlo(mmc(1, 10), load(80, 2500, 250), { runs: 50 });
    expect(performance.now() - t).toBeLessThan(5000);
    expect(r.scaledDurationS).toBe(250);
  });
});

describe("compareDesigns", () => {
  it("twice the app servers beats one at 90% utilisation on p99 in at least 95% of runs", () => {
    const tc = load(90, 300, 30);
    const res = compareDesigns([{ id: "one", graph: mmc(1, 10) }, { id: "two", graph: mmc(1, 10, { instances: 2 }) }], tc, { runs: 50 });
    const win = res.wins.find((w) => w.metric === "read.p99Ms")!;
    expect(win).toMatchObject({ a: "one", b: "two" });
    expect(1 - win.aBetterShare).toBeGreaterThanOrEqual(0.95);
    expect(res.results.one.nodes.find((n) => n.id === "app")!.utilisation).toBeCloseTo(0.9, 1);
  });

  it("uses the same seeds for every design", () => {
    const tc = load(50, 60, 0);
    const res = compareDesigns([{ id: "a", graph: twoTier(1) }, { id: "b", graph: twoTier(1) }], tc, { runs: 5, seed: 3 });
    expect(res.results.a.samples).toEqual(res.results.b.samples);
    expect(res.wins.find((w) => w.metric === "read.p99Ms")!.aBetterShare).toBe(0.5);
  });
});
