// Failure.op: a case can aim at "the database that takes click_event" on a board whose ids it cannot know.
import { describe, expect, it } from "vitest";
import { DesignGraph, Failure, Probe, TestCase } from "@/src/contracts";
import { failureTargets } from "./failures";
import { simulate } from "./index";
import { caseConflict, downNodes, missingTargets } from "./probe";

const graph = DesignGraph.parse({
  version: 1,
  nodes: [
    { id: "client", type: "client", profile: "browser" },
    { id: "app", type: "app_server", profile: "generic", params: { concurrency: 64, serviceMs: 1 } },
    { id: "links", type: "database", profile: "generic", params: { concurrency: 16 } },
    { id: "counter", type: "app_server", profile: "generic", params: { concurrency: 64, serviceMs: 1 } },
    { id: "clicks", type: "database", profile: "generic", params: { concurrency: 16 } },
  ],
  edges: [
    { id: "e1", from: "client", to: "app", protocol: "inproc" },
    { id: "e2", from: "app", to: "links", protocol: "inproc", ops: ["redirect"] },
    { id: "e3", from: "app", to: "counter", protocol: "inproc", ops: ["click_event"] },
    { id: "e4", from: "counter", to: "clicks", protocol: "inproc" }, // names no op: carries what arrives
  ],
});
const down = (extra: object) => ({ nodeId: "*", nodeType: "database" as const, atS: 0, durationS: 30, kind: "down" as const, ...extra });
const tc = (failures: object[]) =>
  TestCase.parse({
    id: "t", label: "t", seed: 1, failures,
    load: { rps: 100, durationS: 30, operations: [{ name: "redirect", share: 0.5, kind: "read" }, { name: "click_event", share: 0.5, kind: "write" }] },
  });

describe("Failure.op", () => {
  it("survives the schemas a scenario and a probe are read through", () => {
    const f = down({ op: "click_event" });
    expect(Failure.parse(f)).toEqual(f);
    expect(tc([f]).failures[0].op).toBe("click_event");
    expect(Probe.parse({ id: "p", label: "p", lessonMd: "l", failures: [f] }).failures[0].op).toBe("click_event");
    expect(Failure.safeParse({ ...f, op: "" }).success).toBe(false);
  });
  it("picks only the boxes of the type that the operation reaches", () => {
    expect(failureTargets(graph, down({}))).toEqual(["links", "clicks"]);
    expect(failureTargets(graph, down({ op: "click_event" }))).toEqual(["clicks"]);
    expect(failureTargets(graph, down({ op: "redirect" }))).toEqual(["links"]);
    expect(failureTargets(graph, down({ op: "create" }))).toEqual([]);
  });
  // The log that `send` writes, and the preferences its senders only read: the arrows look the same, so
  // the operation that also changes the preferences tells them apart.
  it("leaves out the boxes another operation reaches too, unless that is all of them", () => {
    const both = DesignGraph.parse({ ...graph, edges: [...graph.edges, { id: "e5", from: "counter", to: "links", protocol: "inproc" }] });
    const aim = down({ op: "click_event", notOp: "redirect" });
    expect(Failure.parse(aim)).toEqual(aim);
    expect(failureTargets(both, down({ op: "click_event" }))).toEqual(["links", "clicks"]);
    expect(failureTargets(both, aim)).toEqual(["clicks"]);
    const one = { ...both, nodes: both.nodes.filter((n) => n.id !== "clicks"), edges: both.edges.filter((e) => e.to !== "clicks") };
    expect(failureTargets(one, aim)).toEqual(["links"]);
  });
  // Whatever the learner drew to take a queue's messages, it is the box that crashes on a bad one.
  it("finds the box a queue hands the operation to, whatever its type", () => {
    const aim = { nodeId: "*", fromQueue: true as const, op: "click_event", atS: 0, durationS: 30, kind: "down" as const };
    expect(Failure.parse(aim)).toEqual(aim);
    const queued = (type: string, ops?: string[]) => DesignGraph.parse({
      ...graph,
      nodes: [...graph.nodes.filter((n) => n.id !== "counter"), { id: "q", type: "queue", profile: "generic" }, { id: "counter", type, profile: "generic" }, { id: "other", type: "worker", profile: "generic" }],
      edges: [...graph.edges.filter((e) => e.id !== "e3"), { id: "e5", from: "app", to: "q", protocol: "inproc", ops }, { id: "e6", from: "q", to: "counter", protocol: "inproc", ops: ["click_event"] }, { id: "e7", from: "q", to: "other", protocol: "inproc", ops: ["redirect"] }],
    });
    for (const type of ["worker", "app_server"]) for (const ops of [["click_event"], undefined]) expect(failureTargets(queued(type, ops), aim), type).toEqual(["counter"]);
    expect(failureTargets(queued("worker", ["redirect"]), aim)).toEqual([]); // the queue never gets it
    expect(failureTargets(graph, aim)).toEqual([]);
    expect(simulate(graph, tc([aim])).warnings).toContain("ignored failure: no queue hands click_event to a box");
    const workers = { failures: [{ ...down({}), nodeType: "worker" as const }], patch: [] };
    expect(caseConflict(queued("worker"), tc([aim]), workers)).toBe("This test case already has the worker failing");
    expect(caseConflict(graph, tc([aim]), workers)).toBeNull();
  });
  it("leaves a failure that names a box by id as it was", () => {
    expect(failureTargets(graph, down({ nodeId: "links", op: "click_event" }))).toEqual(["links"]);
    expect(failureTargets(graph, down({ nodeId: "gone", nodeType: undefined }))).toEqual([]);
  });
  it("fails that operation and spares the other in a run", () => {
    const r = simulate(graph, tc([down({ op: "click_event" })]));
    expect(r.ops.click_event.errorRate).toBe(1);
    expect(r.ops.redirect.errorRate).toBe(0);
  });
  it("hits the shared store on a board that keeps both in one", () => {
    const one = DesignGraph.parse({ ...graph, nodes: graph.nodes.filter((n) => n.id !== "clicks"), edges: graph.edges.map((e) => (e.to === "clicks" ? { ...e, to: "links" } : e)) });
    const r = simulate(one, tc([down({ op: "click_event" })]));
    expect([r.ops.click_event.errorRate, r.ops.redirect.errorRate]).toEqual([1, 1]);
  });
  it("says so when nothing on the board takes the operation", () => {
    expect(simulate(graph, tc([down({ op: "create" })])).warnings).toContain("ignored failure: no database takes create");
  });
  it("means the same to a Break it probe", () => {
    const probe = { failures: [down({ op: "click_event" })], patch: [] };
    expect(downNodes(graph, probe)).toEqual(["clicks"]);
    expect(missingTargets(graph, probe)).toEqual([]);
    expect(missingTargets(graph, { failures: [down({ op: "create" })], patch: [] })).toEqual(["database"]);
    expect(caseConflict(graph, tc([down({ op: "redirect" })]), probe)).toBeNull();
    expect(caseConflict(graph, tc([down({})]), probe)).toContain("database failing");
  });
});
