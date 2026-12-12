import { describe, expect, it } from "vitest";
import type { DesignGraph } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { unservedOps } from "@/src/sim";
import { simulate } from "@/src/sim/des";
import { applyPatch, opRate, scaleOp } from "./patch";

const s = loadScenario("slice.video-streaming.play-position.mid");
const ref = (id: string) => s.referenceSolutions.find((r) => r.id === id)!.graph;
const pair = (id: string) => s.pairs.find((p) => p.id === id)!;

describe("applying B to a board", () => {
  it("puts a log and writers on the save path only, keeping resume on the store", () => {
    const p = applyPatch(ref("sharded-database"), pair("log-or-direct").patch, s.testCases);
    if (!p.ok) throw new Error(p.why);
    const types = (g: DesignGraph) => g.nodes.map((n) => n.type).sort();
    expect(types(p.graph)).toEqual([...types(ref("sharded-database")), "queue", "worker"].sort());
    const typeOf = (id: string) => p.graph.nodes.find((n) => n.id === id)!.type;
    const path = (op: string) => p.graph.edges.filter((e) => !e.ops || e.ops.includes(op)).map((e) => `${typeOf(e.from)}>${typeOf(e.to)}`).sort();
    expect(path("resume")).toEqual(["app_server>database", "client>load_balancer", "load_balancer>app_server"]);
    expect(path("save_position")).toEqual(["app_server>queue", "client>load_balancer", "load_balancer>app_server", "queue>worker", "worker>database"]);
    expect(p.added).toHaveLength(2);
    expect(s.testCases.every((tc) => simulate(p.graph, tc, { maxRequests: 2000 }).warnings.every((w) => !/unconnected|no route/i.test(w)))).toBe(true);
  });
  it("brings a worker when a queue would feed a store itself, since a queue does no work", () => {
    const p = applyPatch(ref("sharded-database"), [{ op: "add", nodeType: "queue", between: ["app_server", "database"], ops: ["save_position"], profile: "kafka", params: {} }], s.testCases);
    if (!p.ok) throw new Error(p.why);
    const typeOf = (id: string) => p.graph.nodes.find((n) => n.id === id)!.type;
    expect(p.graph.edges.filter((e) => e.from === "b_queue").map((e) => [typeOf(e.to), e.ops])).toEqual([["worker", ["save_position"]]]);
    expect(p.graph.edges.filter((e) => e.from === "b_worker").map((e) => [typeOf(e.to), e.ops])).toEqual([["database", ["save_position"]]]);
    expect(p.added.map(typeOf)).toEqual(["queue", "worker"]);
    expect(p.notes.at(-1)).toBe("Worker added to take the queue's messages");
    for (const tc of s.testCases) expect(unservedOps(p.graph, tc)).toEqual([]);
  });
  it("says why when the board is B already, and points at the box", () => {
    const g = ref("cache-and-log");
    const p = applyPatch(g, pair("log-or-direct").patch, s.testCases);
    expect(p.ok).toBe(false);
    if (p.ok) return;
    expect(p.why).toMatch(/already has a queue/);
    expect(p.nodeIds).toEqual(["queue"]);
  });
  it("says why when there is no arrow to put the box on", () => {
    const g: DesignGraph = { version: 1, nodes: ref("one-database").nodes.filter((n) => n.type !== "database"), edges: ref("one-database").edges.filter((e) => e.to !== "db") };
    const p = applyPatch(g, pair("log-or-direct").patch, s.testCases);
    expect(!p.ok && p.why).toMatch(/no arrow from an app server to a database carrying save position/);
  });
  it("takes a box out and bridges its arrows", () => {
    const p = applyPatch(ref("cache-and-log"), [{ op: "remove", nodeType: "worker" }], s.testCases);
    if (!p.ok) throw new Error(p.why);
    expect(p.graph.edges.some((e) => e.from === "queue" && e.to === "db")).toBe(true);
    expect(p.graph.nodes.some((n) => n.type === "worker")).toBe(false);
  });
  it("scales one operation's rate, its shares and its schedule", () => {
    const ramp = s.testCases.find((t) => t.schedule)!;
    const half = scaleOp(ramp, "save_position", 0.5);
    expect(opRate(half, "save_position")).toBeCloseTo(opRate(ramp, "save_position") / 2);
    expect(opRate(half, "resume")).toBeCloseTo(opRate(ramp, "resume"));
    expect(half.load.operations.reduce((t, o) => t + o.share, 0)).toBeCloseTo(1);
    expect(half.schedule!.filter((g) => g.op === "save_position").at(-1)!.rps).toBe(ramp.schedule!.filter((g) => g.op === "save_position").at(-1)!.rps / 2);
    expect(half.schedule!.find((g) => g.op === "resume")).toEqual(ramp.schedule!.find((g) => g.op === "resume"));
  });
  it("scales a schedule step with no op by that operation's part of it", () => {
    const flush = { ...s.testCases[0], load: { ...s.testCases[0].load, rps: 1000, operations: s.testCases[0].load.operations.slice(0, 2).map((o, i) => ({ ...o, share: [0.9, 0.1][i] })) }, schedule: [{ atS: 10, durationS: 5, rps: 2000, toRps: 4000 }] };
    const op = flush.load.operations[0].name;
    const x3 = scaleOp(flush, op, 3);
    const [g] = x3.schedule!;
    const share = (i: number) => x3.load.operations[i].share;
    // 1,800 of the 2,000 are that operation's: 5,400 now, beside the same 200 of the other.
    expect([g.rps, g.toRps]).toEqual([expect.closeTo(5600), expect.closeTo(11200)]);
    expect([g.rps * share(0), g.rps * share(1)]).toEqual([expect.closeTo(5400), expect.closeTo(200)]);
  });
});
