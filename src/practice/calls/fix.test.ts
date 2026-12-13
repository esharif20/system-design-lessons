import { describe, expect, it } from "vitest";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { analyse } from "@/src/sim";
import { simulate } from "@/src/sim/des";
import { applyPatch, opRate } from "@/src/slices/patch";
import { steadyJudge } from "@/src/slices/sweep";
import { asMarked, fixDiff, markFix, shiftCases, idleWorkers } from "./fix";

const ID = "slice.url-shortener.redirect-storm.mid";
const s = loadScenario(ID);
const shift = s.shift!;
const cached = s.referenceSolutions.find((r) => r.id === "full-design")!.graph;
const run = async (g: DesignGraph, tc: TestCase, maxRequests: number) => simulate(g, tc, { maxRequests });
const name = (id: string) => id;
const set = (g: DesignGraph, id: string, params: Record<string, number>): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, ...params } } : n)) });
const queued = (g: DesignGraph) => {
  const p = applyPatch(g, [{ op: "add", nodeType: "queue", between: ["app_server", "database"], ops: ["create"], profile: "kafka", params: {} }], s.testCases);
  if (!p.ok) throw new Error(p.why);
  return p.graph;
};

// The reference fix: the links table split in two by code. One setting, and a code still lives in one
// place, so the first to ask for an alias keeps it. An append-only store would hold the load as well,
// but it has no unique key, which the problem's own alias rule needs (GH-115 review).
const sharded = (g: DesignGraph): DesignGraph => set(g, "db", { shards: 2 });
const secondCache = (g: DesignGraph): DesignGraph => ({
  ...g,
  nodes: [...g.nodes, { ...g.nodes.find((n) => n.id === "cache")!, id: "cache2" }],
  edges: [...g.edges, { ...g.edges.find((e) => e.id === "e_lookup")!, id: "e_lookup2", to: "cache2" }],
});

// Read after the first cache misses, before the database.
const behindCache = (g: DesignGraph): DesignGraph => ({
  ...g,
  nodes: [...g.nodes, { ...g.nodes.find((n) => n.id === "cache")!, id: "cache2" }],
  edges: g.edges.flatMap((e) => (e.missOf ? [{ ...e, id: "e_second", to: "cache2" }, { ...e, order: e.order + 1, missOf: "e_second" }] : [e])),
});

describe("fixDiff", () => {
  it("counts boxes added and removed, and settings changed, not arrows", () => {
    expect(fixDiff(cached, cached, name)).toEqual([]);
    expect(fixDiff(cached, queued(cached), name).map((c) => c.text)).toEqual(["b_queue added", "b_worker added"]); // a queue brings what takes its messages
    expect(fixDiff(queued(cached), cached, name)).toHaveLength(2);
    expect(fixDiff(cached, set(cached, "app", { instances: 7, concurrency: 2 }), name).map((c) => c.text)).toEqual(["app: concurrency default to 2", "app: instances 6 to 7"]);
  });
  it("pairs a box drawn again with the one it replaces", () => {
    const redrawn = { ...cached, nodes: cached.nodes.map((n) => (n.id === "db" ? { ...n, id: "db2", params: { shards: 2 } } : n)) };
    expect(fixDiff(cached, redrawn, name).map((c) => c.text)).toEqual(["db2: shards default to 2"]);
  });
  it("undoes one setting and leaves the rest", () => {
    const after = set(cached, "app", { instances: 7, concurrency: 2 });
    expect(fixDiff(cached, after, name)[0].undo!(after)).toEqual(set(cached, "app", { instances: 7 }));
  });
});

describe("the URL shortener's shift", () => {
  it("multiplies new links by ten and leaves redirects alone", () => {
    const [now] = shiftCases(s.testCases, shift);
    expect(opRate(now, "create")).toBeCloseTo(10 * opRate(s.testCases[0], "create"));
    expect(opRate(now, "redirect")).toBeCloseTo(opRate(s.testCases[0], "redirect"));
  });
  it.each(["", "@2", "@3"])("breaks the cached reference, and one change is enough (variant %s)", async (v) => {
    const x = loadScenario(ID + v);
    const g = x.referenceSolutions.find((r) => r.id === "full-design")!.graph;
    expect(await markFix(g, g, x.testCases, shift, run, name, s.work)).toMatchObject({ ok: false, broke: "shifted" });
    for (const seed of [1, 2, 3]) {
      const fixed = await markFix(g, sharded(g), x.testCases.map((tc) => ({ ...tc, seed })), shift, run, name, s.work);
      expect(fixed).toMatchObject({ ok: true, spare: [] });
      expect(fixed.changes).toHaveLength(shift.referenceDiff);
    }
  });
  it.each(["", "@2", "@3"])("is not held by a queue that never drains (variant %s)", async (v) => {
    const x = loadScenario(ID + v);
    const g = x.referenceSolutions.find((r) => r.id === "full-design")!.graph;
    // One consumer is over 100% busy before the load even shifts, so the problem's own lag check says no.
    expect(await markFix(g, queued(g), x.testCases, shift, run, name, s.work)).toMatchObject({ ok: false, check: { label: "Queue lag p99 under 2000 ms" } });
    // Where no check looks at lag, the queue still has to keep up.
    const unlagged = x.testCases.map((tc) => ({ ...tc, invariants: tc.invariants.filter((i) => i.kind !== "queue_lag_below") }));
    expect(await markFix(g, queued(g), unlagged, shift, run, name, s.work)).toMatchObject({ ok: false, broke: "shifted", check: { label: "Queues keep up with what arrives" } });
    // Consumers, and workers with a partition each, only move the wait to the full database behind them.
    const wide = set(set(queued(g), "b_queue", { partitions: 70, consumers: 500 }), "b_worker", { instances: 70 });
    expect(await markFix(g, wide, x.testCases.map((tc) => ({ ...tc, invariants: tc.invariants.filter((i) => i.kind !== "monthly_cost_below") })), shift, run, name, s.work)).toMatchObject({ ok: false, broke: "shifted" });
  });
  it.each(["", "@2", "@3"])("is not held by a better hit rate, a bigger cache or more create servers (variant %s)", async (v) => {
    const x = loadScenario(ID + v);
    const g = x.referenceSolutions.find((r) => r.id === "full-design")!.graph;
    for (const [box, params] of [["cache", { hitRate: 0.99 }], ["cache", { instances: 2 }], ["writer", { instances: 2 }]] as const) {
      expect(await markFix(g, set(g, box, params), x.testCases, shift, run, name, s.work), box).toMatchObject({ ok: false, broke: "shifted" });
    }
  });
  it("takes Cassandra too, and says what it costs to keep a code unique there", async () => {
    const appends = { ...cached, nodes: cached.nodes.map((n) => (n.id === "db" ? { ...n, profile: "cassandra" } : n)) };
    expect(await markFix(cached, appends, s.testCases, shift, run, name, s.work)).toMatchObject({ ok: true, price: expect.stringContaining("IF NOT EXISTS") });
    expect(await markFix(cached, sharded(cached), s.testCases, shift, run, name, s.work)).not.toHaveProperty("price");
  });
  it("names an extra box, added or removed, beside the reference fix", async () => {
    expect(await markFix(cached, secondCache(sharded(cached)), s.testCases, shift, run, name, s.work)).toMatchObject({ ok: true, spare: ["cache2 added"] });
    const a = sharded(cached);
    const noBalancer = { ...a, nodes: a.nodes.filter((n) => n.id !== "lb"), edges: a.edges.filter((e) => e.to !== "lb").map((e) => (e.from === "lb" ? { ...e, from: "client" } : e)) };
    expect(await markFix(cached, noBalancer, s.testCases, shift, run, name, s.work)).toMatchObject({ ok: true, spare: ["Load balancer removed"] });
  });
  it("takes an added box out from the middle of an arrow, and puts a removed one back", () => {
    const pairs = (g: DesignGraph) => g.edges.map((e) => `${e.from}>${e.to}:${e.ops ?? "all"}`).sort();
    const q = queued(cached);
    const out = fixDiff(cached, q, name).reduce((g, c) => c.undo!(g), q);
    expect(out.nodes.map((n) => n.id)).toEqual(cached.nodes.map((n) => n.id));
    expect(pairs(out)).toEqual(pairs(cached));
    // One change is undone at a time, so one box is missing here: the worker stays, the queue comes back.
    const noQueue = fixDiff(cached, q, name)[0].undo!(q);
    expect(noQueue.nodes.map((n) => n.id)).toEqual([...cached.nodes.map((n) => n.id), "b_worker"]);
    const back = fixDiff(q, noQueue, name)[0].undo!(noQueue);
    expect(pairs(back)).toEqual(pairs(q));
  });
  it("is not held by luck on one seed: a single load balancer passes seed 1 only", async () => {
    expect(await markFix(cached, set(cached, "lb", { instances: 1 }), s.testCases, shift, run, name, s.work)).toMatchObject({ ok: false, broke: "shifted" });
  });
  it("names the changes the fix holds without", async () => {
    const v = await markFix(cached, set(sharded(cached), "lb", { instances: 1 }), s.testCases, shift, run, name, s.work);
    expect(v).toMatchObject({ ok: true, spare: ["lb: instances 2 to 1"] });
  });
  it.each([["cache", "hitRate", 0.99, "hit rate"], ["db", "serviceMs", 1, "service time"]] as const)("does not take a better number typed into %s's %s for a fix, and says why", async (box, key, value, label) => {
    const typed = set(cached, box, { [key]: value });
    expect(await markFix(cached, typed, s.testCases, shift, run, name, s.work)).toMatchObject({ ok: false, broke: "shifted" });
    expect(fixDiff(cached, typed, name).map((c) => c.text)).toEqual([`${box}: ${label} default to ${value} (not used when marking: it describes the work, not the design)`]);
  });
  it("marks an added cache at the rate the problem states", () => {
    const g = asMarked(cached, set(behindCache(cached), "cache2", { hitRate: 0.99 }), s.testCases, s.work);
    expect(g.nodes.find((n) => n.id === "cache2")!.params).toMatchObject({ hitRate: 0.1 });
    expect(g.nodes.find((n) => n.id === "cache")!.params).toMatchObject({ hitRate: 0.9 });
  });
  it("rejects a fix that loses the original case", async () => {
    const v = await markFix(cached, set(sharded(cached), "app", { instances: 2 }), s.testCases, shift, run, name, s.work);
    expect(v).toMatchObject({ ok: false, broke: "original" });
  });
});

// GH-113: a run of 5,000 requests is a fraction of a second, so the steady state is judged as well.
describe("a load the short run is too short to show", () => {
  const slice = (id: string, ref: string, v = "") => {
    const x = loadScenario(`slice.${id}.mid${v}`);
    return { cases: x.testCases, graph: x.referenceSolutions.find((r) => r.id === ref)!.graph };
  };
  const times = (op: string, factor: number) => ({ id: "t", label: `${op} x${factor}`, op, factor, referenceDiff: 1 });
  it("names the box that cannot keep up, though every check passed", async () => {
    const { cases, graph } = slice("ticketing.event-page", "full-design");
    const more = times("seat_map", 8);
    for (const tc of shiftCases(cases, more)) expect((await run(graph, tc, 5000)).invariants.every((i) => i.pass)).toBe(true);
    const v = await markFix(graph, graph, cases, more, run, (id) => `Box ${id}`);
    expect(v).toMatchObject({ ok: false, broke: "shifted", check: { label: "Box app can't keep up: work arrives faster than it finishes", busy: { nodeId: "app" } } });
  });
  it.each(["", "@2", "@3"])("lets a case's own lag check say how much backlog is too much (variant %s)", async (v) => {
    const { cases, graph } = slice("ride-hailing.stadium-requests", "full-design", v);
    expect((await markFix(graph, graph, cases, times("request_ride", 1), run, name)).ok).toBe(true);
    const more = await markFix(graph, graph, cases, times("request_ride", 4), run, name);
    expect(more).toMatchObject({ ok: false, broke: "shifted", check: { label: "Queue lag p99 under 60000 ms" } });
  });
  it("is not held by more consumers in front of a full database", async () => {
    const { cases, graph } = slice("ride-hailing.stadium-requests", "full-design");
    const judge = steadyJudge(set(graph, "queue", { consumers: 100 }), async (g, tc) => analyse(g, tc), name);
    expect(await judge(shiftCases(cases, times("request_ride", 4))[0])).toMatchObject({ label: "Queue lag p99 under 60000 ms", hottest: { nodeId: "db" } });
    // With no lag check to judge it, the backlog has to drain.
    const unjudged = cases.map((tc) => ({ ...tc, invariants: tc.invariants.filter((i) => i.kind !== "queue_lag_below") }));
    expect(await judge(unjudged[0], true)).toMatchObject({ busy: { nodeId: "db" } });
    expect(await markFix(graph, graph, unjudged, times("request_ride", 1), run, name)).toMatchObject({ ok: false, check: { label: "Queues keep up with what arrives" } });
  });
});

describe("workers past a Kafka queue's partitions", () => {
  type Node = DesignGraph["nodes"][number];
  const box = (id: string, type: Node["type"], profile: string, params: Node["params"] = {}): Node => ({ id, type, profile, params });
  const board = (nodes: Node[], arrows: [string, string][]): DesignGraph => ({ version: 1, nodes, edges: arrows.map(([from, to]) => ({ id: `${from}-${to}`, from, to, protocol: "http1_json", fanout: 1, order: 0, async: false })) });
  const fed = (instances: number, partitions?: number, profile = "kafka") => board([box("q", "queue", profile, partitions ? { partitions } : {}), box("w", "worker", "go", { instances })], [["q", "w"]]);
  it("counts the ones with nothing to read, once the fix adds workers", () => {
    expect(idleWorkers(fed(1, 2), fed(5, 2))).toBe(3);
    expect(idleWorkers(fed(1, 2), fed(2, 2))).toBe(0);
    expect(idleWorkers(fed(1), fed(3))).toBe(2); // no number set: one partition
  });
  it("says nothing of spare workers the board had before, only of the ones added", () => {
    expect(idleWorkers(fed(4, 2), fed(4, 2))).toBe(0);
    expect(idleWorkers(fed(4, 2), fed(5, 2))).toBe(1);
    expect(idleWorkers(fed(4, 4), fed(4, 2))).toBe(0); // fewer partitions, but no worker added
  });
  it("counts a new box of workers, and each box on its own, as each reads the whole queue", () => {
    const two = board([box("q", "queue", "kafka", { partitions: 2 }), box("w", "worker", "go", { instances: 2 }), box("x", "worker", "go", { instances: 3 })], [["q", "w"], ["q", "x"]]);
    expect(idleWorkers(fed(2, 2), two)).toBe(1);
  });
  it("leaves out a queue without partitions, and workers with other work or a second queue", () => {
    expect(idleWorkers(fed(1, 1, "sqs"), fed(9, 1, "sqs"))).toBe(0);
    const also = (instances: number, from: Node) => board([...fed(instances, 2).nodes, from], [["q", "w"], [from.id, "w"]]);
    const app = box("a", "app_server", "go");
    expect(idleWorkers(also(1, app), also(5, app))).toBe(0);
    const second = box("q2", "queue", "kafka", { partitions: 1 });
    expect(idleWorkers(also(1, second), also(5, second))).toBe(2);
  });
});
