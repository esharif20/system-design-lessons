// GH-116, lane b's second pair: the unique ID generator and metrics monitoring, held to the same
// promises as fullDesign.b.test.ts. The ID generator is a small design by nature, and has no async path.
import { describe, expect, it } from "vitest";
import type { DesignGraph, GraphEdge, TestCase } from "@/src/contracts";
import { withWork } from "@/src/scenario/work";
import { variantId } from "@/src/scenario/variants/core";
import { simulate } from "@/src/sim/des";
import { breakingPoint } from "@/src/slices/sweep";
import { dropped, failed, joined, merged, set } from "./designEdits";
import { loadHidden } from "./hidden";
import { loadScenario } from "./index";

type Edit = (g: DesignGraph) => DesignGraph;
type Row = {
  id: string;
  best: string;
  size: [number, number]; // how many boxes the full design may have
  tested: string[];
  weak: Record<string, string>; // each weaker design, and the case it loses work in whatever its size
  servers: number[];
  round: [why: string, edit: Edit, check: string][];
  same: [label: string, edit: Edit][];
};
// One arrow for one operation, drawn in place of others.
const arrow = (from: string, to: string, op: string, async = false): GraphEdge => ({ id: `x_${op}`, from, to, protocol: "http1_json", fanout: 1, order: 0, async, ops: [op] });
const instead = (g: DesignGraph, gone: string[], ...edges: GraphEdge[]): DesignGraph => ({ ...g, edges: [...g.edges.filter((e) => !gone.includes(e.id)), ...edges] });
const profile = (g: DesignGraph, id: string, to: string, params: Record<string, number>): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, profile: to, params } : n)) });
const redis = (g: DesignGraph): DesignGraph => ({ ...g, nodes: [...g.nodes, { id: "counter", type: "cache", profile: "redis", params: {} }] });

const ROWS: Row[] = [
  {
    id: "slice.unique-id-generator.order-ids.mid",
    best: "snowflake",
    size: [4, 6],
    tested: ["Order servers", "Server numbers"],
    weak: { sequence: "shared-down", "sharded-sequence": "shared-down" },
    servers: [8, 14],
    round: [
      ["IDs made by the number service", (g) => merged(g, "app", "registrar"), "id_p99"],
      ["a counter in Redis", (g) => instead(redis(g), [], arrow("app", "counter", "next_id")), "errors"],
      ["every ID written to the number table", (g) => instead(g, [], arrow("app", "registry", "next_id")), "errors"],
      ["server numbers kept only in memory", (g) => instead(redis(dropped(g, "registry")), [], arrow("registrar", "counter", "renew_number")), "number_p99"],
      ["server numbers that nothing keeps", (g) => dropped(g, "registry"), "number_p99"],
    ],
    same: [["Load balancer", (g) => joined(g, "lb")], ["Number service", (g) => joined(g, "registrar")]],
  },
  {
    id: "slice.metrics-monitoring.flush-burst.mid",
    best: "full-design",
    size: [9, 12],
    tested: ["Collector", "Point queue", "Writers", "Points store", "Recent panels", "Old points", "Alert checkers"],
    weak: { postgres: "store-down", "write-store": "store-down", queued: "checkers-down" },
    servers: [8, 14],
    round: [
      ["points taken in by the query service", (g) => merged(g, "app", "reader"), "ingest_p99"],
      ["points sent straight to the writers", (g) => instead(g, ["e_ingest_q", "e_take"], arrow("app", "writer", "ingest", true)), "errors"],
      ["points the queue writes to the store, with no writers", (g) => joined(g, "writer"), "errors"],
      ["points written straight to the store, waiting", (g) => instead(dropped(g, "writer"), ["e_ingest_q"], arrow("app", "db", "ingest")), "errors"],
      ["alert checks sent straight to the workers", (g) => instead(g, ["e_alert_q", "e_alert_take"], arrow("app", "checker", "alert_check", true)), "errors"],
      ["one Postgres behind the queue", (g) => profile(g, "db", "postgres", {}), "lag"],
      ["no copy of recent panels, however many copies of the store", (g) => set(joined(g, "cache"), "db", { shards: 4, replicas: 3 }), "errors"],
      ["old points left in the store", (g) => merged(g, "old", "db"), "old_p99"],
      ["alert checks done by the writers", (g) => merged(g, "checker", "writer"), "alert_p99"],
      ["alert checks done by the collector", (g) => merged(g, "checker", "app"), "alert_p99"],
    ],
    same: [["Load balancer", (g) => joined(g, "lb")], ["Query service", (g) => merged(g, "reader", "app")], ["Roll-up worker", (g) => merged(g, "roller", "checker")]],
  },
];

const SIZES = [1, 2, 3];
const seeded = (cases: TestCase[]) => [1, 2, 3].flatMap((seed) => cases.map((tc) => ({ ...tc, seed })));
const unbudgeted = (cases: TestCase[]) => cases.map((tc) => ({ ...tc, invariants: tc.invariants.filter((i) => i.kind !== "monthly_cost_below") }));
const at = (id: string, best: string, v: number) => {
  const s = loadScenario(variantId(id, v));
  const on = (g: DesignGraph) => withWork(g, { work: s.work, cases: s.testCases });
  const ref = (r: string) => s.referenceSolutions.find((x) => x.id === r)!.graph;
  return { s, on, ref, full: ref(best) };
};

describe.each(ROWS)("$id", ({ id, best, size, tested, weak, servers, round, same }) => {
  const { s, on, full } = at(id, best, 1);
  const boxes = full.nodes.filter((n) => n.type !== "client");
  const review = s.reviewOnly!.map((r) => r.label);

  it("gives a reason for each box the run cannot test", () => {
    expect(boxes.length).toBeGreaterThanOrEqual(size[0]);
    expect(boxes.length).toBeLessThanOrEqual(size[1]);
    for (const r of s.reviewOnly!) {
      expect(boxes.find((n) => n.label === r.label)?.type, r.label).toBe(r.type);
      expect(r.why.length).toBeGreaterThan(40);
    }
    expect(boxes.map((n) => n.label!).filter((l) => !review.includes(l))).toEqual(tested);
    expect(same.map(([l]) => l).sort()).toEqual([...review].sort());
    expect(Object.keys(weak).sort()).toEqual(s.referenceSolutions.map((r) => r.id).filter((r) => r !== best).sort());
  });
  it.each(tested)("fails a check without the %s", (label) => {
    expect(failed(on(dropped(full, boxes.find((n) => n.label === label)!.id)), unbudgeted(s.testCases))).not.toEqual([]);
  });
  it.each(round)("fails on every size and seed with %s", (_why, edit, check) => {
    for (const v of SIZES) {
      const x = at(id, best, v);
      for (const seed of [1, 2, 3]) expect(failed(x.on(edit(x.full)), unbudgeted(x.s.testCases).map((tc) => ({ ...tc, seed }))), `size ${v}, seed ${seed}`).toContain(check);
    }
  }, 120_000);
  it.each(same)("still passes every check without the %s, so it is marked as reviewed", (_label, edit) => {
    for (const m of [5000, 50_000]) expect(failed(on(edit(full)), seeded(s.testCases), m)).toEqual([]);
  }, 120_000);
  it.each(SIZES)("every weaker design loses work in an outage, however it is scaled (size %i)", (v) => {
    const x = at(id, best, v);
    for (const [w, outage] of Object.entries(weak)) for (const shards of [1, 4, 12]) for (const replicas of [1, 4]) for (const instances of servers) {
      const g = ["checker", "writer"].reduce((d, n) => set(d, n, { instances: 20 }), set(set(x.ref(w), "db", { shards, replicas }), "app", { instances }));
      expect(failed(x.on(g), unbudgeted(seeded(x.s.testCases.filter((t) => t.id === outage)))).filter((c) => c === "errors"), `${w}: ${shards} shards, ${replicas} replicas, ${instances} servers`).toHaveLength(3);
    }
  }, 240_000);
  it.each(SIZES)("holds every case on every seed itself (size %i)", (v) => {
    const x = at(id, best, v);
    for (const m of [4000, 5000, 50_000]) expect(failed(x.on(x.full), seeded(x.s.testCases), m), `${m} requests`).toEqual([]);
  }, 120_000);
  it.each(SIZES)("breaks at the same load within one step on seeds 1 to 3 (size %i)", async (v) => {
    const x = at(id, best, v);
    const xs: number[] = [];
    for (const seed of [1, 2, 3]) xs.push((await breakingPoint(x.on(x.full), x.s.testCases.map((tc) => ({ ...tc, seed })), async (d, tc, maxRequests) => simulate(d, tc, { maxRequests }))).at!);
    expect(Math.min(...xs)).toBeGreaterThan(1);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(0.1 + 1e-9);
  }, 120_000);
});

// Another answer that works, said openly rather than hidden.
it.each(SIZES)("metrics holds on a dozen or so Postgres shards behind the queue, over the budget (size %i)", (v) => {
  const { s, on, full, ref } = at("slice.metrics-monitoring.flush-burst.mid", "full-design", v);
  const g = on(profile(full, "db", "postgres", { shards: 16 }));
  expect(failed(g, unbudgeted(seeded(s.testCases)))).toEqual([]);
  expect(failed(g, s.testCases)).toContain("budget");
  expect(ref("queued")).toBeDefined();
  expect(s.referenceSolutions.find((r) => r.id === "queued")!.whyMd).toMatch(/a dozen shards/);
}, 120_000);

// A handful of these reach a run, so in an outage they can all fail by luck, which reads as "nothing
// got through" and would fail a right answer.
it.each([["slice.unique-id-generator.order-ids.mid", "renew_number"], ["slice.metrics-monitoring.flush-burst.mid", "roll_up"]])("%s judges %s by speed only while nothing is down", (id, op) => {
  for (const tc of loadScenario(id).testCases) expect(tc.invariants.some((i) => i.kind === "p99_below" && i.op === op), tc.id).toBe(tc.failures.length === 0);
});

// The size of the store is what the run asks for: no node to spare that the text calls needed.
it.each(SIZES)("metrics sizes its store to the flush less what the queue spreads out (size %i)", (v) => {
  const id = "slice.metrics-monitoring.flush-burst.mid";
  const { s, on, full, ref } = at(id, "full-design", v);
  const nodes = (g: DesignGraph) => g.nodes.find((n) => n.id === "db")!.params.shards!;
  const flush = s.testCases[0].schedule![0];
  const late = s.testCases[0].invariants.find((i) => i.kind === "queue_lag_below")!;
  const needs = (flush.rps * flush.durationS) / (flush.durationS + (late.kind === "queue_lag_below" ? late.ms / 1000 : NaN));
  expect(nodes(full)).toBe(Math.ceil(needs / 32_000));
  expect(nodes(ref("write-store"))).toBe(Math.ceil(flush.rps / 32_000));
  const { guide } = loadHidden(variantId(id, v)).rubric.find((r) => r.id === "r_count")!;
  expect(guide).toContain(`so ${["one node", "two nodes"][nodes(full) - 1]}. Written to directly`);
  // One node fewer is too few, wherever there is one to take away.
  if (nodes(full) > 1) expect(failed(on(set(full, "db", { shards: nodes(full) - 1 })), seeded(s.testCases), 50_000)).toContain("lag");
}, 120_000);
it("metrics says that price alone turns down Postgres behind the queue", () => {
  const { s, on, full } = at("slice.metrics-monitoring.flush-burst.mid", "full-design", 1);
  expect([...new Set(failed(on(profile(full, "db", "postgres", { shards: 10 })), seeded(s.testCases)))]).toEqual(["budget"]);
  const hidden = loadHidden(variantId("slice.metrics-monitoring.flush-burst.senior", 1));
  expect(s.referenceSolutions.find((r) => r.id === "queued")!.whyMd).toMatch(/only the price is against Postgres/);
  expect(hidden.rubric.find((r) => r.id === "r_store")!.guide).toMatch(/every check but the budget/);
  expect(hidden.followUps.find((f) => f.id === "fu_shards")!.good).toMatch(/The reason not to is the price/);
}, 60_000);

it("metrics tells the learner the same wait for a point as the run allows", () => {
  const id = "slice.metrics-monitoring.flush-burst.mid";
  const lag = (c: string) => loadScenario(id).testCases.find((t) => t.id === c)!.invariants.find((i) => i.kind === "queue_lag_below");
  expect([lag("flush-burst"), lag("store-down")]).toMatchObject([{ ms: 5000 }, { ms: 60_000 }]);
  expect(loadHidden(id).facts.find((f) => f.id === "f_late")!.answer).toMatch(/5 seconds.*a minute/);
});
