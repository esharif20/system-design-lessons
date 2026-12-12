// A run is shortened to fit its request budget. Lag that grows with the clock (an outage waited out, a
// backlog that never clears) has to be reported on the test case's clock, or a short run passes what a
// long one fails. Lag that does not (handling a message, a brief line) is the same at any length.
import { describe, expect, it } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { simulate } from "./index";

// client -> app -> queue -> worker -> store. Each message takes about 10 ms of a worker.
const graph = (consumers: number) =>
  DesignGraph.parse({
    version: 1,
    nodes: [
      { id: "client", type: "client", profile: "browser" },
      { id: "app", type: "app_server", profile: "generic", params: { concurrency: 64, serviceMs: 1 } },
      { id: "q", type: "queue", profile: "generic", params: { serviceMs: 0.1, consumers } },
      { id: "worker", type: "worker", profile: "generic", params: { concurrency: 64, serviceMs: 10 } },
    ],
    edges: [
      { id: "e1", from: "client", to: "app", protocol: "inproc" },
      { id: "e2", from: "app", to: "q", protocol: "inproc" },
      { id: "e3", from: "q", to: "worker", protocol: "inproc" },
    ],
  });
const tc = (failures: object[] = [], load: object = {}) =>
  TestCase.parse({
    id: "t", label: "t", seed: 1, failures,
    load: { rps: 1000, durationS: 60, warmupS: 0, operations: [{ name: "save", share: 1, kind: "write" }], ...load },
    invariants: [{ id: "lag", kind: "queue_lag_below", ms: 2000 }],
  });
const down = { nodeId: "worker", atS: 20, durationS: 20, kind: "down" };
const SEEDS = [1, 2, 3];
const SHORT = [4000, 5000, 20_000]; // of 60,000
const lag = (g: DesignGraph, t: TestCase, maxRequests: number, seed = 1) => simulate(g, t, { maxRequests, seed }).queueLagMs!;

describe("queue lag on a shortened run", () => {
  // Low readings are the price of never calling a sound queue late: what chance could explain is left out.
  it.each([
    ["an outage waited out", graph(40), tc([down]), 0.75],
    ["a backlog that grows all the way through", graph(8), tc(), 0.65], // 125% of 8 consumers
    // The top of a brief peak is not a standing line, so it reads lowest.
    ["a burst the consumers catch up with", graph(15), tc([], { burst: { atS: 15, durationS: 15, multiplier: 2 } }), 0.4],
  ] as const)("reads close to the whole run for %s", (_what, g, t, low) => {
    const whole = lag(g, t, 1e6).p99Ms;
    expect(whole).toBeGreaterThan(3000);
    for (const m of SHORT) for (const seed of SEEDS) {
      const r = simulate(g, t, { maxRequests: m, seed });
      expect(r.queueLagMs!.p99Ms / whole, `${m} requests, seed ${seed}`).toBeGreaterThan(low);
      expect(r.queueLagMs!.p99Ms / whole, `${m} requests, seed ${seed}`).toBeLessThan(1.25);
      expect(r.invariants[0]).toMatchObject({ pass: false, actual: r.queueLagMs!.p99Ms });
    }
  });

  it.each([["well inside", 40], ["close to", 11]])("does not stretch the lag of a queue %s its capacity", (_what, consumers) => {
    const whole = lag(graph(consumers), tc(), 1e6).p99Ms;
    expect(whole).toBeLessThan(400);
    for (const m of SHORT) for (const seed of SEEDS) expect(lag(graph(consumers), tc(), m, seed).p99Ms, `${m} requests, seed ${seed}`).toBeLessThan(Math.max(2 * whole, 400));
  });

  it("shows the same wait on the timeline", () => {
    const { series } = simulate(graph(40), tc([down]), { maxRequests: 5000, series: true });
    const at = (s: number) => series!.windows.find((w) => w.atS >= s)!.queueLagP99Ms!;
    expect(at(10)).toBeLessThan(200);
    expect(at(21)).toBeGreaterThan(15_000);
    expect(at(50)).toBeLessThan(200);
  });

  // GH-115 re-review, defect B: two click workers passed at 50,000 requests and failed at 200,000.
  it("gives the URL shortener's two-worker design one verdict at every length", () => {
    const s = loadScenario("slice.url-shortener.redirect-storm.mid");
    const full = s.referenceSolutions.find((r) => r.id === "full-design")!.graph;
    const two = { ...full, nodes: full.nodes.map((n) => (n.id === "counter" ? { ...n, params: { ...n.params, instances: 2 } } : n)) };
    const misses = (g: DesignGraph, id: string, maxRequests: number, seed: number) => simulate(g, s.testCases.find((t) => t.id === id)!, { maxRequests, seed }).invariants.filter((i) => !i.pass).map((i) => i.id);
    for (const m of [5000, 50_000, 200_000]) for (const seed of SEEDS) {
      expect(misses(two, "click-storm", m, seed), `${m}, seed ${seed}`).toContain("click_lag");
      for (const t of s.testCases) expect(misses(full, t.id, m, seed), `${t.id} ${m}, seed ${seed}`).toEqual([]);
    }
  }, 60_000);
});
