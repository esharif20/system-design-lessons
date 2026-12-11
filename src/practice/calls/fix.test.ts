import { describe, expect, it } from "vitest";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { simulate } from "@/src/sim/des";
import { applyPatch, opRate } from "@/src/slices/patch";
import { fixDiff, markFix, shiftCases } from "./fix";

const ID = "slice.url-shortener.redirect-storm.mid";
const s = loadScenario(ID);
const shift = s.shift!;
const cached = s.referenceSolutions.find((r) => r.id === "cache-aside")!.graph;
const run = async (g: DesignGraph, tc: TestCase, maxRequests: number) => simulate(g, tc, { maxRequests });
const name = (id: string) => id;
const set = (g: DesignGraph, id: string, params: Record<string, number>): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, ...params } } : n)) });
const queued = (g: DesignGraph) => {
  const p = applyPatch(g, [{ op: "add", nodeType: "queue", between: ["app_server", "database"], ops: ["create"], profile: "kafka", params: {} }], s.testCases);
  if (!p.ok) throw new Error(p.why);
  return p.graph;
};

// The reference fix: a store that takes writes by appending them. One setting.
const appends = (g: DesignGraph): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.type === "database" ? { ...n, profile: "cassandra" } : n)) });
const secondCache = (g: DesignGraph): DesignGraph => ({
  ...g,
  nodes: [...g.nodes, { ...g.nodes.find((n) => n.id === "cache")!, id: "cache2" }],
  edges: [...g.edges, { ...g.edges.find((e) => e.id === "e_lookup")!, id: "e_lookup2", to: "cache2" }],
});

describe("fixDiff", () => {
  it("counts boxes added and removed, and settings changed, not arrows", () => {
    expect(fixDiff(cached, cached, name)).toEqual([]);
    expect(fixDiff(cached, queued(cached), name).map((c) => c.text)).toEqual(["b_queue added"]);
    expect(fixDiff(queued(cached), cached, name)).toHaveLength(1);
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
    const g = x.referenceSolutions.find((r) => r.id === "cache-aside")!.graph;
    expect(await markFix(g, g, x.testCases, shift, run, name)).toMatchObject({ ok: false, broke: "shifted" });
    for (const seed of [1, 2, 3]) {
      const fixed = await markFix(g, appends(g), x.testCases.map((tc) => ({ ...tc, seed })), shift, run, name);
      expect(fixed).toMatchObject({ ok: true, spare: [] });
      expect(fixed.changes).toHaveLength(shift.referenceDiff);
    }
  });
  it.each(["", "@2", "@3"])("is not held by a queue that never drains (variant %s)", async (v) => {
    const x = loadScenario(ID + v);
    const g = x.referenceSolutions.find((r) => r.id === "cache-aside")!.graph;
    expect(await markFix(g, queued(g), x.testCases, shift, run, name)).toMatchObject({ ok: false, broke: "shifted", check: { label: "Queues keep up with what arrives" } });
  });
  it("names an extra box, added or removed, beside the reference fix", async () => {
    expect(await markFix(cached, secondCache(appends(cached)), s.testCases, shift, run, name)).toMatchObject({ ok: true, spare: ["cache2 added"] });
    const a = appends(cached);
    const noBalancer = { ...a, nodes: a.nodes.filter((n) => n.id !== "lb"), edges: [...a.edges.filter((e) => e.from !== "lb" && e.to !== "lb"), { ...a.edges.find((e) => e.id === "e_client_lb")!, id: "direct", to: "app" }] };
    expect(await markFix(cached, noBalancer, s.testCases, shift, run, name)).toMatchObject({ ok: true, spare: ["Load balancer removed"] });
  });
  it("takes an added box out from the middle of an arrow, and puts a removed one back", () => {
    const pairs = (g: DesignGraph) => g.edges.map((e) => `${e.from}>${e.to}:${e.ops ?? "all"}`).sort();
    const q = queued(cached);
    const out = fixDiff(cached, q, name)[0].undo!(q);
    expect(out.nodes.map((n) => n.id)).toEqual(cached.nodes.map((n) => n.id));
    expect(pairs(out)).toEqual(pairs(cached));
    const back = fixDiff(q, cached, name)[0].undo!(cached);
    expect(pairs(back)).toEqual(pairs(q));
  });
  it("is not held by luck on one seed: a single load balancer passes seed 1 only", async () => {
    expect(await markFix(cached, set(cached, "lb", { instances: 1 }), s.testCases, shift, run, name)).toMatchObject({ ok: false, broke: "shifted" });
  });
  it("names the changes the fix holds without", async () => {
    const v = await markFix(cached, set(appends(cached), "lb", { instances: 1 }), s.testCases, shift, run, name);
    expect(v).toMatchObject({ ok: true, spare: ["lb: instances 2 to 1"] });
  });
  it("rejects a fix that loses the original case", async () => {
    const v = await markFix(cached, set(appends(cached), "app", { instances: 2 }), s.testCases, shift, run, name);
    expect(v).toMatchObject({ ok: false, broke: "original" });
  });
});
