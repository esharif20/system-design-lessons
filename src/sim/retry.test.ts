// A queue keeps a message until it is handled: when a consumer's call fails because a box is down, the
// message goes back and is tried again with backoff, so an outage shows as lag and loses nothing.
import { describe, expect, it } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { simulate } from "./index";

// client -> app -> queue -> worker -> store
const graph = DesignGraph.parse({
  version: 1,
  nodes: [
    { id: "client", type: "client", profile: "browser" },
    { id: "app", type: "app_server", profile: "generic", params: { concurrency: 8, serviceMs: 2 } },
    { id: "q", type: "queue", profile: "generic", params: { serviceMs: 0.5, consumers: 16 } },
    { id: "worker", type: "worker", profile: "generic", params: { concurrency: 16, serviceMs: 10 } },
    { id: "store", type: "database", profile: "generic", params: { concurrency: 16, serviceMs: 5 } },
  ],
  edges: [
    { id: "e1", from: "client", to: "app", protocol: "inproc" },
    { id: "e2", from: "app", to: "q", protocol: "inproc" },
    { id: "e3", from: "q", to: "worker", protocol: "inproc" },
    { id: "e4", from: "worker", to: "store", protocol: "inproc" },
  ],
});
const tc = (failures: object[] = [], load: object = {}) =>
  TestCase.parse({
    id: "t", label: "t", seed: 1, failures,
    load: { rps: 80, durationS: 60, warmupS: 0, operations: [{ name: "save", share: 1, kind: "write" }], ...load },
    invariants: [{ id: "lag", kind: "queue_lag_below", ms: 1000 }, { id: "errors", kind: "error_rate_below", max: 0.01 }],
  });
const down = (nodeId: string, extra: object = {}) => ({ nodeId, atS: 20, durationS: 10, kind: "down", ...extra });
const writes = (r: ReturnType<typeof simulate>) => r.nodes.find((n) => n.id === "store")!.throughputRps * 60;

describe("a queue through an outage behind it", () => {
  const up = simulate(graph, tc());

  it.each(["worker", "store"])("holds messages while the %s is down, and shows the wait as lag", (id) => {
    const r = simulate(graph, tc([down(id)]));
    expect(r.ops.save.errorRate).toBe(0);
    expect(r.ops.save.p99Ms).toBe(up.ops.save.p99Ms);
    expect(r.invariants.map((i) => [i.id, i.pass])).toEqual([["lag", false], ["errors", true]]);
    // The first message of the outage waits it out, plus at most one longest gap between tries.
    expect(r.queueLagMs!.p99Ms).toBeGreaterThan(9_000);
    expect(r.queueLagMs!.p99Ms).toBeLessThan(16_000);
    expect(r.queueLagMs!.p50Ms).toBeLessThan(100);
  });

  it("writes every message in the end, once it is back", () => {
    // 80 a second for 60 s; the last few of the outage land well before the end.
    expect(writes(up)).toBeGreaterThan(4500);
    expect(writes(simulate(graph, tc([down("store")]))) / writes(up)).toBeGreaterThan(0.99);
  });

  it("ends even when the outage outlasts the load", () => {
    const r = simulate(graph, tc([down("store", { durationS: 60 })]));
    expect(r.ops.save.errorRate).toBe(0);
    expect(r.queueLagMs!.p99Ms).toBeGreaterThan(35_000);
  });

  it("does not hold up messages that go to a box that is up", () => {
    const two = DesignGraph.parse({
      ...graph,
      nodes: [...graph.nodes, { id: "other", type: "worker", profile: "generic", params: { concurrency: 16, serviceMs: 10 } }],
      edges: [...graph.edges.map((e) => (e.id === "e3" ? { ...e, ops: ["save"] } : e)), { id: "e5", from: "q", to: "other", protocol: "inproc", ops: ["note"] }, { id: "e6", from: "other", to: "store", protocol: "inproc" }],
    });
    const operations = [{ name: "save", share: 0.01, kind: "write" }, { name: "note", share: 0.99, kind: "write" }];
    const r = simulate(two, tc([down("worker")], { operations }));
    expect(r.queueLagMs!.p50Ms).toBeLessThan(100);
    expect(r.queueLagMs!.p99Ms).toBeLessThan(1000);
  });

  it("shrinks its waits with a shortened run, as the outage does, and still reports the whole wait", () => {
    const r = simulate(graph, tc([down("store")]), { maxRequests: 480 }); // a tenth of the run
    expect(r.scaledDurationS).toBeCloseTo(6, 1);
    expect(r.queueLagMs!.p99Ms).toBeGreaterThan(8_000);
    expect(r.queueLagMs!.p99Ms).toBeLessThan(16_000);
  });

  it("takes a long backlog through an outage that fails every call at once", () => {
    const straight = DesignGraph.parse({ ...graph, nodes: graph.nodes.filter((n) => n.id !== "worker").map((n) => (n.id === "q" ? { ...n, params: { serviceMs: 0.01, consumers: 1, partitions: 8 } } : n)), edges: [graph.edges[0], graph.edges[1], { id: "e3", from: "q", to: "store", protocol: "inproc" }] });
    const r = simulate(straight, tc([down("store", { atS: 1, durationS: 58 })], { rps: 800 }));
    expect(r.queueLagMs!.p99Ms).toBeGreaterThan(50_000);
  });

  it("still drops a message turned away by a full box: nothing is down to wait for", () => {
    const full = DesignGraph.parse({ ...graph, nodes: graph.nodes.map((n) => (n.id === "worker" ? { ...n, params: { concurrency: 1, serviceMs: 20, maxQueue: 1 } } : n)) });
    const r = simulate(full, tc());
    expect(r.queueLagMs!.p99Ms).toBeLessThan(1000);
  });
});
