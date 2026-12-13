// A partition is read by one box of a worker pool at a time, so boxes past the partition count sit idle.
import { describe, expect, it } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { analyse } from "./analytical";
import { simulate } from "./des";
import { buildModel } from "./model";

type P = Record<string, number>;
const design = (queue: P, worker: P, profile = "kafka") =>
  DesignGraph.parse({
    version: 1,
    nodes: [
      { id: "c", type: "client", profile: "browser", params: {} },
      { id: "q", type: "queue", profile, params: { consumers: 64, serviceMs: 0.01, ...queue } },
      { id: "w", type: "worker", profile: "generic", params: { concurrency: 1, serviceMs: 10, ...worker } },
      { id: "db", type: "database", profile: "generic", params: { serviceMs: 0.01, concurrency: 64 } },
    ],
    edges: [["c", "q"], ["q", "w"], ["w", "db"]].map(([from, to]) => ({ id: `${from}-${to}`, from, to })),
  });
const load = (rps: number, over: object = {}) =>
  TestCase.parse({ id: "t", label: "t", seed: 1, load: { rps, durationS: 20, operations: [{ name: "save", share: 1, kind: "write" }] }, invariants: [{ id: "lag", kind: "queue_lag_below", ms: 1000 }], ...over });
const util = (r: { nodes: { id: string; utilisation: number }[] }, id = "w") => r.nodes.find((n) => n.id === id)!.utilisation;

describe("workers reading a Kafka queue", () => {
  // Each box does 100 a second. At 300 a second four boxes keep up and two do not.
  it("leaves boxes past the partition count idle, in both engines", () => {
    for (const run of [analyse, simulate]) {
      const enough = run(design({ partitions: 4 }, { instances: 4 }), load(300));
      const few = run(design({ partitions: 2 }, { instances: 4 }), load(300));
      expect(enough.invariants[0].pass).toBe(true);
      expect(util(enough)).toBeCloseTo(0.75, 1);
      expect(few.invariants[0].pass).toBe(false);
      // The two that work, not an average with the idle two. The steady engine shows all they are asked for;
      // in a run the queue holds back what they cannot take.
      expect(util(few)).toBeGreaterThan(run === analyse ? 1.4 : 0.95);
      expect(few.warnings.some((w) => w.startsWith("idle: w "))).toBe(true);
      expect(enough.warnings.some((w) => w.startsWith("idle: "))).toBe(false);
    }
  });

  it("gives the same answer as having only the boxes that work, less what the idle ones cost", () => {
    const [idle, none] = [4, 2].map((instances) => analyse(design({ partitions: 2 }, { instances }), load(150)));
    expect(idle.queueLagMs).toEqual(none.queueLagMs);
    expect(util(idle)).toBe(util(none));
    const [a, b] = [4, 2].map((instances) => simulate(design({ partitions: 2 }, { instances }), load(150, { load: { rps: 150, durationS: 300, operations: [{ name: "save", share: 1, kind: "write" }] } }), { maxRequests: 50_000 }));
    expect(a.queueLagMs!.p50Ms / b.queueLagMs!.p50Ms).toBeCloseTo(1, 0);
    const go = (instances: number) => analyse({ ...design({ partitions: 2 }, {}), nodes: design({ partitions: 2 }, {}).nodes.map((n) => (n.id === "w" ? { ...n, profile: "go", params: { instances } } : n)) } as DesignGraph, load(10)).monthlyCostUsd;
    expect(go(4)).toBeGreaterThan(go(2));
  });

  it("changes nothing where partitions cover the boxes, or the queue has none", () => {
    for (const g of [design({ partitions: 4 }, { instances: 4 }), design({ partitions: 9 }, { instances: 4 }), design({}, { instances: 4 }, "generic"), design({ partitions: 2 }, { instances: 4 }, "generic"), design({}, { instances: 4 }, "sqs")]) {
      const m = buildModel(g);
      expect(m.nodes.get("w")!.classes).toEqual([{ first: 0, count: 4, readShare: 1, writeShare: 1 }]);
      expect([...m.out.values()].flat().every((e) => e.boxes === undefined)).toBe(true);
    }
  });

  it("hands a dead box's partitions to one that was idle", () => {
    const down = (instances: number) => simulate(design({ partitions: 2 }, { instances }), load(150, { failures: [{ nodeId: "w", atS: 5, durationS: 10, kind: "down", instances: 2 }] }));
    expect(down(4).invariants[0].pass).toBe(true);
    expect(down(2).invariants[0].pass).toBe(false); // nobody left to take them
  });

  it("caps only the queue's own work, and lets two queues use different boxes", () => {
    const base = design({ partitions: 2 }, { instances: 4 });
    const two = DesignGraph.parse({ ...base, nodes: [...base.nodes, { ...base.nodes[1], id: "q2" }], edges: [...base.edges.map((e) => ({ ...e, ops: e.from === "c" || e.from === "q" ? ["save"] : undefined })), { id: "c-q2", from: "c", to: "q2", ops: ["other"] }, { id: "q2-w", from: "q2", to: "w", ops: ["other"] }] });
    const both = load(300, { load: { rps: 300, durationS: 20, operations: [{ name: "save", share: 0.5, kind: "write" }, { name: "other", share: 0.5, kind: "write" }] } });
    for (const run of [analyse, simulate]) {
      const r = run(two, both);
      expect(r.invariants[0].pass).toBe(true);
      expect(util(r)).toBeCloseTo(0.75, 1);
    }
    // All the work in one of them has only its two boxes.
    const skew = load(300, { load: { rps: 300, durationS: 20, operations: [{ name: "save", share: 0.9, kind: "write" }, { name: "other", share: 0.1, kind: "write" }] } });
    for (const run of [analyse, simulate]) expect(util(run(two, skew))).toBeGreaterThan(run === analyse ? 1.3 : 0.95);
  });
});
