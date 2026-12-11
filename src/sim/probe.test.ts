import { describe, expect, it } from "vitest";
import { DesignGraph, Probe, TestCase } from "@/src/contracts";
import { applyProbe, caseConflict, downNodes, missingTargets, probeTargets } from "./probe";

const graph = DesignGraph.parse({
  version: 1,
  nodes: [
    { id: "c", type: "client", profile: "browser", params: {} },
    { id: "k", type: "cache", profile: "generic", params: { hitRate: 0.9, instances: 2 } },
    { id: "d", type: "database", profile: "generic", params: {} },
  ],
  edges: [
    { id: "e1", from: "c", to: "k", protocol: "http1_json" },
    { id: "e2", from: "k", to: "d", protocol: "http1_json" },
  ],
});
const tc = TestCase.parse({
  id: "steady",
  label: "Steady",
  load: { rps: 100, durationS: 10, operations: [{ name: "read", share: 1, kind: "read" }] },
  failures: [{ nodeId: "d", atS: 1, durationS: 1, kind: "slow", factor: 2 }],
  seed: 1,
});
const probe = (p: object) => Probe.parse({ id: "p", label: "P", lessonMd: "Shows it.", ...p });

describe("applyProbe", () => {
  it("patches every node of the type and leaves the input alone", () => {
    const before = structuredClone(graph);
    const out = applyProbe(graph, tc, probe({ patch: [{ nodeType: "cache", params: { hitRate: 0.2 } }] }));
    expect(out.graph.nodes.find((n) => n.id === "k")!.params).toEqual({ hitRate: 0.2, instances: 2 });
    expect(out.graph.nodes.find((n) => n.id === "d")).toBe(graph.nodes[2]);
    expect(graph).toEqual(before);
  });

  it("adds failures to the test case's own and sets the burst", () => {
    const burst = { atS: 2, durationS: 3, multiplier: 3 };
    const out = applyProbe(graph, tc, probe({ failures: [{ nodeId: "*", nodeType: "cache", atS: 1, durationS: 5, kind: "down" }], burst }));
    expect(out.testCase.failures).toHaveLength(2);
    expect(out.testCase.failures[1]).toMatchObject({ nodeType: "cache", kind: "down" });
    expect(out.testCase.load.burst).toEqual(burst);
    expect(out.testCase.id).toBe("steady+p");
    expect(tc.load.burst).toBeUndefined();
  });

  it("keeps the test case's burst when the probe has none", () => {
    const withBurst = { ...tc, load: { ...tc.load, burst: { atS: 1, durationS: 1, multiplier: 2 } } };
    expect(applyProbe(graph, withBurst, probe({})).testCase.load.burst).toEqual(withBurst.load.burst);
  });

  it("names the component types a probe needs and which are missing", () => {
    const p = probe({ failures: [{ nodeId: "*", nodeType: "queue", atS: 1, durationS: 1, kind: "down" }], patch: [{ nodeType: "cache", params: { hitRate: 0.1 } }] });
    expect(probeTargets(p).sort()).toEqual(["cache", "queue"]);
    expect(missingTargets(graph, p)).toEqual(["queue"]);
    expect(missingTargets(graph, probe({ burst: { atS: 0, durationS: 1, multiplier: 3 } }))).toEqual([]);
  });

  it("lists the nodes a probe takes down, not the ones it only slows", () => {
    expect(downNodes(graph, probe({ failures: [{ nodeId: "*", nodeType: "cache", atS: 1, durationS: 1, kind: "down" }, { nodeId: "*", nodeType: "database", atS: 1, durationS: 1, kind: "slow", factor: 2 }] }))).toEqual(["k"]);
  });
});

describe("caseConflict", () => {
  const p = (x: object) => Probe.parse({ id: "p", label: "P", lessonMd: "Shows it.", ...x });
  it("turns a burst probe off on a case with its own spike", () => {
    const spiky = { ...tc, load: { ...tc.load, burst: { atS: 1, durationS: 1, multiplier: 2 } } };
    expect(caseConflict(graph, spiky, p({ burst: { atS: 2, durationS: 2, multiplier: 3 } }))).toBe("This test case already has a load spike");
    expect(caseConflict(graph, tc, p({ burst: { atS: 2, durationS: 2, multiplier: 3 } }))).toBeNull();
  });
  it("turns a failure probe off where the case already fails that type, by id or by type", () => {
    // tc slows node "d", a database, by id only.
    expect(caseConflict(graph, tc, p({ failures: [{ nodeId: "*", nodeType: "database", atS: 1, durationS: 1, kind: "down" }] }))).toBe("This test case already has the database failing");
    expect(caseConflict(graph, tc, p({ failures: [{ nodeId: "*", nodeType: "cache", atS: 1, durationS: 1, kind: "down" }] }))).toBeNull();
    expect(caseConflict(graph, tc, p({ patch: [{ nodeType: "database", params: { concurrency: 1 } }] }))).toBeNull();
  });
  it("turns every probe off on a case with its own timeline", () => {
    const timed = { ...tc, schedule: [{ atS: 1, durationS: 1, rps: 5 }] };
    expect(caseConflict(graph, timed, p({ patch: [{ nodeType: "database", params: { concurrency: 1 } }] }))).toBe("This test case already plays its own timeline");
  });
});
