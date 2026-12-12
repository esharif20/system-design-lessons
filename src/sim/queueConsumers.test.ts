// A queue's consumers are busy for the downstream service demand, not for downstream queueing waits:
// a saturated worker behind a queue is the bottleneck, and the queue is not.
import { describe, expect, it } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { load } from "./__fixtures__/graphs";
import { analyse, monteCarlo, simulate } from "./index";

// client -> app -> queue (8 consumers) -> worker (20 ms) -> db (5 ms).
const pipeline = (workerConcurrency: number): DesignGraph =>
  DesignGraph.parse({
    version: 1,
    nodes: [
      { id: "client", type: "client", profile: "browser" },
      { id: "app", type: "app_server", profile: "generic", params: { concurrency: 8, serviceMs: 2 } },
      { id: "q", type: "queue", profile: "generic", params: { serviceMs: 0.5, consumers: 8 } },
      { id: "worker", type: "app_server", profile: "generic", params: { concurrency: workerConcurrency, serviceMs: 20 } },
      { id: "db", type: "database", profile: "generic", params: { serviceMs: 5, concurrency: 16 } },
    ],
    edges: [
      { id: "e1", from: "client", to: "app", protocol: "inproc" },
      { id: "e2", from: "app", to: "q", protocol: "inproc" },
      { id: "e3", from: "q", to: "worker", protocol: "inproc" },
      { id: "e4", from: "worker", to: "db", protocol: "inproc" },
    ],
  });

describe("queue consumers behind a saturated worker", () => {
  const tc = load(200, 100, 10);
  const saturated = analyse(pipeline(2), tc); // worker: 200/s * 20 ms / 2 = 200%
  const healthy = analyse(pipeline(8), tc); // worker: 50%
  const node = (r: typeof saturated, id: string) => r.nodes.find((n) => n.id === id)!;

  it("marks the worker, not the queue, as the bottleneck", () => {
    expect(node(saturated, "worker").utilisation).toBeCloseTo(2, 2);
    expect(node(saturated, "worker").bottleneck).toBe(true);
    expect(node(saturated, "q").bottleneck).toBe(false);
  });

  it("keeps the queue at its consumers' service-based load", () => {
    // 200/s * (20 + 5) ms / 8 consumers = 62.5%, with no downstream waits in it.
    const service = (200 * 25) / 1000 / 8;
    expect(node(saturated, "q").utilisation).toBeLessThanOrEqual(service + 0.01);
    expect(node(saturated, "q").utilisation).toBeCloseTo(node(healthy, "q").utilisation, 6);
  });

  it("still grows the queue lag when the worker is saturated", () => {
    expect(saturated.queueLagMs!.p99Ms).toBeGreaterThan(healthy.queueLagMs!.p99Ms);
  });
});

// The DES blocks each consumer for the whole downstream call (waits included), so lag grows, but
// counts only the wait-free service as its busy time. The worker shows at 100% (blocked consumers
// throttle what reaches it); the queue's load matches the analytical service demand.
describe("queue consumers behind a saturated worker (DES)", () => {
  const tc = load(200, 100, 10);
  const opts = { maxRequests: 20000 };
  const saturated = simulate(pipeline(2), tc, opts);
  const healthy = simulate(pipeline(8), tc, opts);
  const expected = analyse(pipeline(2), tc).nodes.find((n) => n.id === "q")!.utilisation;
  const node = (r: typeof saturated, id: string) => r.nodes.find((n) => n.id === id)!;

  it("marks the worker, not the queue, as the bottleneck", () => {
    expect(node(saturated, "worker").utilisation).toBeGreaterThan(0.95);
    expect(node(saturated, "worker").bottleneck).toBe(true);
    expect(node(saturated, "q").bottleneck).toBe(false);
  });

  it("keeps the queue near the analytical service-based load", () => {
    expect(Math.abs(node(saturated, "q").utilisation - expected) / expected).toBeLessThan(0.1);
    expect(Math.abs(node(healthy, "q").utilisation - expected) / expected).toBeLessThan(0.1);
  });

  it("still grows the queue lag when the worker is saturated", () => {
    expect(saturated.queueLagMs!.p99Ms).toBeGreaterThan(10 * healthy.queueLagMs!.p99Ms);
  });

  it("carries over to Monte Carlo", () => {
    const mc = monteCarlo(pipeline(2), tc, { runs: 3, maxRequests: 5000 });
    expect(node(mc, "worker").bottleneck).toBe(true);
    expect(node(mc, "q").bottleneck).toBe(false);
    expect(node(mc, "q").utilisation).toBeLessThan(1);
  });
});

// The steady model once averaged a queue's work over every operation in the design, and measured it on
// steps as wide as the slowest box needs, so a busy queue of quick messages could read as idle.
describe("a queue's load counts its own messages and nothing else", () => {
  const tc = (shares: Record<string, number>, rps: number) =>
    TestCase.parse({ id: "t", label: "t", seed: 1, load: { rps, durationS: 60, warmupS: 10, operations: Object.entries(shares).map(([name, share]) => ({ name, share, kind: name === "look" ? "read" : "write" })) }, failures: [], invariants: [] });
  const arrow = (from: string, to: string, ops?: string[]) => ({ id: `${from}-${to}`, from, to, protocol: "inproc", ...(ops && { ops }) });
  // Quick saves (0.5 ms + 0.5 ms) through one queue, and slow jobs (400 ms) through another.
  const g = DesignGraph.parse({
    version: 1,
    nodes: [
      { id: "client", type: "client", profile: "browser" },
      { id: "app", type: "app_server", profile: "generic", params: { concurrency: 64, serviceMs: 0.1, instances: 4 } },
      { id: "saves", type: "queue", profile: "generic", params: { serviceMs: 0.01, consumers: 16 } },
      { id: "writer", type: "worker", profile: "generic", params: { concurrency: 64, serviceMs: 0.5 } },
      { id: "jobs", type: "queue", profile: "generic", params: { serviceMs: 0.01, consumers: 64 } },
      { id: "coder", type: "worker", profile: "generic", params: { concurrency: 64, serviceMs: 400 } },
      { id: "db", type: "database", profile: "generic", params: { serviceMs: 0.5, concurrency: 64 } },
    ],
    edges: [arrow("client", "app"), arrow("app", "saves", ["save"]), arrow("saves", "writer"), arrow("writer", "db"), arrow("app", "jobs", ["job"]), arrow("jobs", "coder"), arrow("coder", "db"), arrow("app", "db", ["look"])],
  });
  const load1 = (shares: Record<string, number>, rps: number, id: string) => {
    const c = tc(shares, rps);
    return [analyse(g, c), simulate(g, c, { maxRequests: 50_000 })].map((r) => r.nodes.find((n) => n.id === id)!.utilisation);
  };

  it("is not diluted by traffic that never enters the queue", () => {
    // 8,000 saves a second * 1 ms / 16 consumers = 50%, whether or not anyone is reading.
    const [alone] = load1({ save: 1 }, 8000, "saves");
    const [mixed, run] = load1({ save: 0.8, look: 0.2 }, 10_000, "saves");
    expect(alone).toBeCloseTo(0.5, 2);
    expect(mixed).toBeCloseTo(0.5, 2);
    expect(Math.abs(run - mixed)).toBeLessThan(0.05);
  });
  it("keeps quick work beside a slow box", () => {
    const [steady, run] = load1({ save: 0.999, job: 0.001 }, 8000, "saves");
    expect(steady).toBeCloseTo(0.5, 2);
    expect(Math.abs(run - steady)).toBeLessThan(0.05);
  });
  it("counts the slow work on the slow queue", () => {
    // 80 jobs a second * 400.5 ms / 64 consumers = 50%.
    expect(load1({ save: 0.99, job: 0.01 }, 8000, "jobs")[0]).toBeCloseTo(0.5, 2);
  });
});
