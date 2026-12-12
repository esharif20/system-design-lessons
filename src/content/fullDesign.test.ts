// GH-115: in a full reference design every box earns its place. Either a check fails without it, or it
// is listed in reviewOnly with the reason the run cannot test it. GH-116 adds a row per problem.
import { describe, expect, it } from "vitest";
import type { DesignGraph, GraphEdge, TestCase } from "@/src/contracts";
import { simulate } from "@/src/sim/des";
import { variantId } from "@/src/scenario/variants/core";
import { breakingPoint } from "@/src/slices/sweep";
import { shiftCases } from "@/src/practice/calls/fix";
import { LINKS } from "@/src/tour/stages";
import { loadScenario } from "./index";
import { sliceId } from "./slices";

const failed = (g: DesignGraph, cases: TestCase[], maxRequests = 5000) => cases.flatMap((tc) => simulate(g, tc, { maxRequests }).invariants.filter((i) => !i.pass).map((i) => i.id));
const edgesOff = (g: DesignGraph, id: string) => g.edges.filter((e) => e.from !== id && e.to !== id);

// The box goes and its arrows with it: its work is not done.
const dropped = (g: DesignGraph, id: string): DesignGraph => ({ ...g, nodes: g.nodes.filter((n) => n.id !== id), edges: edgesOff(g, id) });
// The box goes and whoever called it calls what it called, waiting for the answer.
const joined = (g: DesignGraph, id: string): DesignGraph => {
  const bridges = g.edges.filter((e) => e.to === id).flatMap((i) =>
    g.edges.filter((o) => o.from === id).map((o): GraphEdge => ({ ...o, id: `${i.id}+${o.id}`, from: i.from, order: i.order + o.order, async: false, ops: i.ops && o.ops ? i.ops.filter((x) => o.ops!.includes(x)) : (i.ops ?? o.ops) })),
  );
  return { ...g, nodes: g.nodes.filter((n) => n.id !== id), edges: [...edgesOff(g, id), ...bridges] };
};
// One box does another's work as well as its own.
const merged = (g: DesignGraph, id: string, into: string): DesignGraph => ({
  ...g,
  nodes: g.nodes.filter((n) => n.id !== id),
  edges: g.edges.map((e) => ({ ...e, from: e.from === id ? into : e.from, to: e.to === id ? into : e.to })),
});
const set = (g: DesignGraph, id: string, params: Record<string, number>): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, ...params } } : n)) });

const s = loadScenario(sliceId("url-shortener", "redirect-storm", "mid"));
const full = s.referenceSolutions.find((r) => r.id === "full-design")!.graph;
const review = new Set(s.reviewOnly!.map((r) => r.label));
const boxes = full.nodes.filter((n) => n.type !== "client");
const tested = boxes.filter((n) => !review.has(n.label!)).map((n) => [n.label!, n.id] as const);

describe("the URL shortener's full design", () => {
  it("has 9 to 12 boxes, and gives a reason for each one the run cannot test", () => {
    expect(boxes.length).toBeGreaterThanOrEqual(9);
    expect(boxes.length).toBeLessThanOrEqual(12);
    for (const r of s.reviewOnly!) {
      expect(boxes.find((n) => n.label === r.label)?.type).toBe(r.type);
      expect(r.why.length).toBeGreaterThan(40);
    }
    expect(tested.map(([l]) => l)).toEqual(["Redirect service", "Hot links", "Links", "Click queue", "Click counter", "Click store"]);
  });

  it.each(tested)("fails a check without the %s", (_label, id) => {
    expect(failed(dropped(full, id), s.testCases)).not.toEqual([]);
  });

  // Dropping a box is the weak test: its work stops. These ask whether a smaller design could do the
  // same work, and each names the check that says no.
  it("needs the queue: without it a click message waits for the count", () => {
    for (const seed of [1, 2, 3]) expect(failed(joined(full, "queue"), s.testCases.map((tc) => ({ ...tc, seed })))).toContain("click_p99");
  });
  it("needs the cache: without it redirects outrun the links table", () => {
    expect(failed(dropped(full, "cache"), s.testCases)).toContain("redirect_p99");
  });
  it("needs the redirect service's own pool: the create service cannot take the clicks too", () => {
    expect(failed(merged(full, "app", "writer"), s.testCases)).toContain("redirect_p99");
  });
  it("needs enough click workers: with one the counts fall behind", () => {
    expect(failed(set(full, "counter", { instances: 1 }), s.testCases, 50_000)).toContain("click_lag");
  });
  it("needs a store for the counts: in the links table they leave it unable to keep up", async () => {
    const b = await breakingPoint(merged(full, "clicks", "db"), s.testCases, async (g, tc, maxRequests) => simulate(g, tc, { maxRequests }));
    expect(b.at).toBe(1);
  });

  // The cheapest ways round a box (GH-115 review): each of these passed every check once.
  const SEEDS = [1, 2, 3];
  const onSeeds = (cases: TestCase[]) => SEEDS.flatMap((seed) => cases.map((tc) => ({ ...tc, seed })));
  const unbudgeted = (cases: TestCase[]) => cases.map((tc) => ({ ...tc, invariants: tc.invariants.filter((i) => i.kind !== "monthly_cost_below") }));
  const size = (v: number) => loadScenario(variantId(sliceId("url-shortener", "redirect-storm", "mid"), v));
  const refOf = (x: typeof s, id: string) => x.referenceSolutions.find((r) => r.id === id)!.graph;

  it.each(SEEDS)("needs the queue even when the clicks are sent straight to the workers without waiting (variant %i)", (v) => {
    const x = size(v);
    const g = dropped(refOf(x, "full-design"), "queue");
    const direct = { ...g, edges: [...g.edges, { ...full.edges.find((e) => e.id === "e_click")!, to: "counter" }] };
    for (const tc of onSeeds(unbudgeted(x.testCases.filter((t) => t.id === "click-store-down")))) expect(failed(direct, [tc]), `seed ${tc.seed}`).not.toEqual([]);
  });
  it.each(SEEDS)("needs a store of its own for the counts, however the links table is scaled (variant %i)", (v) => {
    const x = size(v);
    for (const shards of [1, 2, 4]) for (const replicas of [1, 2, 3]) {
      const g = set(merged(refOf(x, "full-design"), "clicks", "db"), "db", { shards, replicas });
      expect(failed(g, unbudgeted(x.testCases)), `${shards} shards, ${replicas} replicas`).not.toEqual([]);
    }
  });
  it.each(SEEDS)("no weaker reference passes when it is scaled up, with no budget to stop it (variant %i)", (v) => {
    const x = size(v);
    for (const weak of ["every-read", "count-inline"]) for (const shards of [1, 2, 4]) for (const replicas of [1, 2, 3]) for (const instances of [7, 12]) {
      const g = set(set(refOf(x, weak), "db", { shards, replicas }), "app", { instances });
      expect(failed(g, unbudgeted(x.testCases)), `${weak}: ${shards} shards, ${replicas} replicas, ${instances} servers`).not.toEqual([]);
    }
  }, 120_000);
  it.each(SEEDS)("holds every case on every seed itself (variant %i)", (v) => {
    const x = size(v);
    for (const m of [4000, 5000, 50_000]) expect(failed(refOf(x, "full-design"), onSeeds(x.testCases), m), `${m} requests`).toEqual([]);
  }, 60_000);

  // The other half of the promise: these really do make no difference to the run.
  it.each([["Load balancer", "lb"], ["Gateway", "gateway"], ["Code counter", "codes"]])("still passes every check without the %s, so it is marked as reviewed", (label, id) => {
    expect(review.has(label)).toBe(true);
    expect(failed(joined(full, id), s.testCases)).toEqual([]);
  });
  it("still passes with creates in the redirect service, so the split is marked as reviewed", () => {
    expect(review.has("Create service")).toBe(true);
    expect(failed(merged(full, "writer", "app"), s.testCases)).toEqual([]);
  });
  it("claims no more for the split than is true: a flood of creates slows clicks through the links table either way", async () => {
    const flood = shiftCases(s.testCases, s.shift!);
    expect(failed(full, flood)).toContain("redirect_p99");
    expect(failed(merged(set(full, "db", { shards: 2 }), "writer", "app"), flood)).toEqual([]);
    expect(s.reviewOnly!.find((r) => r.label === "Create service")!.why).not.toMatch(/flood|slow/i);
    expect(LINKS.find((l) => l.to === "writer")!.why).not.toMatch(/flood|slow/i);
  });

  it.each([1, 2, 3])("breaks at the same load within one step on seeds 1 to 3 (variant %i)", async (v) => {
    const x = loadScenario(variantId(sliceId("url-shortener", "redirect-storm", "mid"), v));
    const g = x.referenceSolutions.find((r) => r.id === "full-design")!.graph;
    const at = [];
    for (const seed of [1, 2, 3]) at.push((await breakingPoint(g, x.testCases.map((tc) => ({ ...tc, seed })), async (d, tc, maxRequests) => simulate(d, tc, { maxRequests }))).at!);
    expect(Math.min(...at)).toBeGreaterThan(1);
    expect(Math.max(...at) - Math.min(...at)).toBeLessThanOrEqual(0.1 + 1e-9);
  }, 60_000);
});
