// Async work handed straight to a box with no queue in front: nothing holds it, so it is lost when the
// box is down or full, and late when the box is busy. The caller's own wait does not change.
import { describe, expect, it } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { withQueue } from "./__fixtures__/graphs";
import { analyse, monteCarlo, simulate } from "./index";

type Params = Record<string, number>;
// client -> app, which tells a worker something and does not wait.
const direct = (worker: Params, edge: object = {}) =>
  DesignGraph.parse({
    version: 1,
    nodes: [
      { id: "client", type: "client", profile: "browser" },
      { id: "app", type: "app_server", profile: "generic", params: { concurrency: 8, serviceMs: 2 } },
      { id: "worker", type: "worker", profile: "generic", params: { concurrency: 1, serviceMs: 20, ...worker } },
    ],
    edges: [
      { id: "e1", from: "client", to: "app", protocol: "inproc" },
      { id: "e2", from: "app", to: "worker", protocol: "inproc", async: true, ...edge },
    ],
  });
const tc = (rps: number, extra: object = {}) =>
  TestCase.parse({
    id: "t", label: "t", seed: 1,
    load: { rps, durationS: 60, warmupS: 5, operations: [{ name: "read", share: 1, kind: "read", servedBy: ["app_server"] }] },
    invariants: [{ id: "lag", kind: "queue_lag_below", ms: 500 }, { id: "errors", kind: "error_rate_below", max: 0.01 }, { id: "p99", kind: "p99_below", ms: 50 }],
    ...extra,
  });
const misses = (r: ReturnType<typeof simulate>) => r.invariants.filter((i) => !i.pass).map((i) => i.id);
const down = (nodeId: string) => ({ failures: [{ nodeId, atS: 20, durationS: 20, kind: "down" }] });
const engines = [
  ["simulate", simulate],
  ["analyse", analyse],
  ["monteCarlo", (g: DesignGraph, t: TestCase) => monteCarlo(g, t, { runs: 3, maxRequests: 4000 })],
] as const;

describe("async work sent straight to a box", () => {
  it.each(engines)("%s: is late when the box is busy, and the caller does not wait", (name, run) => {
    const busy = run(direct({}), tc(80)); // 160% of one worker
    expect(misses(busy)).toEqual(["lag"]);
    const idle = run(direct({ concurrency: 8 }), tc(80));
    expect(misses(idle)).toEqual([]);
    expect(idle.queueLagMs!.p50Ms).toBeGreaterThan(10);
    // The analytical layer's grid is too coarse beside a long backlog to compare the two exactly.
    if (name === "simulate") expect(idle.ops.read.p99Ms).toBe(busy.ops.read.p99Ms);
  });

  it("is lost while the box is down, and the caller still gets its answer", () => {
    const up = simulate(direct({ concurrency: 8 }), tc(80));
    const r = simulate(direct({ concurrency: 8 }), tc(80, down("worker")));
    expect(misses(r)).toEqual(["errors"]);
    expect(r.ops.read.errorRate).toBeGreaterThan(0.3);
    expect(r.ops.read.errorRate).toBeLessThan(0.42); // 20 of the 55 s measured
    expect(r.ops.read.p99Ms).toBe(up.ops.read.p99Ms);
    expect(r.ops.read.count).toBe(up.ops.read.count);
    expect(r.ops.read.throughputRps).toBeLessThan(up.ops.read.throughputRps * 0.7);
  });

  it.each(engines)("%s: is lost when the box's own line is full", (_n, run) => {
    const r = run(direct({ maxQueue: 2 }), tc(80));
    expect(misses(r)).toContain("errors");
    expect(r.ops.read.errorRate).toBeGreaterThan(0.3);
  });

  it("is lost when a box further along is down", () => {
    const g = direct({ concurrency: 8 });
    const deeper = DesignGraph.parse({ ...g, nodes: [...g.nodes, { id: "db", type: "database", profile: "generic" }], edges: [...g.edges, { id: "e3", from: "worker", to: "db", protocol: "inproc" }] });
    expect(misses(simulate(deeper, tc(80, down("db"))))).toEqual(["errors"]);
  });

  it("counts a request once, however much of its work is lost", () => {
    const r = simulate(direct({ concurrency: 8 }, { fanout: 3 }), tc(80, down("worker")));
    expect(r.ops.read.errorRate).toBeLessThan(0.42);
    const all = simulate(direct({ concurrency: 8 }), tc(80, { failures: [{ nodeId: "worker", atS: 0, durationS: 60, kind: "down" }, { nodeId: "app", atS: 20, durationS: 20, kind: "down" }] }));
    expect(all.ops.read.errorRate).toBe(1);
    expect(all.ops.read.throughputRps).toBe(0);
  });

  it("shows on the timeline when it happens", () => {
    const { series } = simulate(direct({ concurrency: 8 }), tc(80, down("worker")), { series: true });
    const at = (s: number) => series!.windows.find((w) => w.atS >= s)!;
    expect(at(10).ops.read.errorRate).toBe(0);
    expect(at(10).queueLagP99Ms).toBeGreaterThan(10);
    expect(at(28).ops.read.errorRate).toBe(1);
  });

  it("leaves a queue to hold the work: the same outage loses nothing the caller was promised", () => {
    const g = withQueue(8);
    const async = DesignGraph.parse({ ...g, edges: g.edges.map((e) => (e.to === "q" ? { ...e, async: true } : e)) });
    expect(simulate(async, tc(80, down("worker"))).ops.read.errorRate).toBe(0);
  });

  // The send itself has to land: a queue that is down holds nothing.
  it.each([false, true])("is lost when the queue it is sent to is down (traced: %s)", (trace) => {
    const g = withQueue(8);
    const async = DesignGraph.parse({ ...g, edges: g.edges.map((e) => (e.to === "q" ? { ...e, async: true } : e)) });
    const up = simulate(async, tc(80), { trace });
    const r = simulate(async, tc(80, down("q")), { trace, series: true });
    expect(up.ops.read.errorRate).toBe(0);
    expect(misses(r)).toEqual(["errors"]);
    expect(r.ops.read.errorRate).toBeGreaterThan(0.3);
    expect(r.ops.read.errorRate).toBeLessThan(0.42); // 20 of the 55 s measured
    expect(r.ops.read.p99Ms).toBe(up.ops.read.p99Ms);
    expect(r.series!.windows.find((w) => w.atS >= 28)!.ops.read.errorRate).toBe(1);
  });

  it("does not count the time to reach a queue as lag of its own", () => {
    const g = withQueue(8);
    const async = DesignGraph.parse({ ...g, edges: g.edges.map((e) => (e.to === "q" ? { ...e, async: true } : e)) });
    expect(simulate(async, tc(80)).queueLagMs).toEqual(simulate(g, tc(80)).queueLagMs);
  });
});
