// GH-102: the unique ID generator at the request budgets practice really uses: 4,000 (the run
// drawer), 5,000 (the pass mark and build mode) and 50,000 (server grading). At each size the
// reference (each server makes its own IDs) passes on seeds 1 to 3, one database sequence fails the
// lesson check, and the previous rung's fixes (a sharded sequence, a cache in front, replicas) fail
// however far they are turned up.
import { gbpMonth } from "@/src/contracts/money";
import { describe, expect, it, vi } from "vitest";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { simulate } from "@/src/sim/des";
import { unservedOps } from "@/src/sim";
import { variantId } from "@/src/scenario/variants/core";
import { loadScenario } from "./index";
import { sliceId } from "./slices";

vi.mock("server-only", () => ({}));
const { loadHidden } = await import("./hidden");

const BUDGETS = [4000, 5000, 50_000];
const SEEDS = [1, 2, 3];
const failed = (g: DesignGraph, tc: TestCase, maxRequests: number, seed = tc.seed) => simulate(g, tc, { maxRequests, seed }).invariants.filter((i) => !i.pass).map((i) => i.id);
const tune = (g: DesignGraph, id: string, params: Record<string, number>): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, ...params } } : n)) });
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const arrow = (from: string, to: string) => ({ id: `e_${from}_${to}`, from, to, protocol: "http1_json" as const, fanout: 1, order: 0, async: false });
// A cache between the servers and the sequence: an ID is a write, so every call passes through.
const cached = (g: DesignGraph): DesignGraph => ({
  ...g,
  nodes: [...g.nodes, { id: "cache", type: "cache", profile: "redis", params: {} }],
  edges: [...g.edges.filter((e) => e.to !== "db"), arrow("app", "cache"), arrow("cache", "db")],
});

describe("unique ID generator", () => {
  const at = (size: number) => loadScenario(variantId(sliceId("unique-id-generator", "order-ids", "mid"), size));

  const ids = (tc: TestCase) => Math.round(tc.load.rps * tc.load.operations.find((o) => o.name === "next_id")!.share);

  it.each([1, 2, 3])("size %i: the reference passes, one sequence fails and no fix passes", (size) => {
    const s = at(size);
    const g = Object.fromEntries(s.referenceSolutions.map((r) => [r.id, r.graph])) as Record<string, DesignGraph>;
    const [tc] = s.testCases;
    for (const budget of BUDGETS) {
      for (const seed of SEEDS) expect(failed(g.snowflake, tc, budget, seed), `reference, ${budget} requests, seed ${seed}`).toEqual([]);
      expect(failed(g.sequence, tc, budget), `one sequence, ${budget}`).toContain("id_p99");
    }
    // One load balancer and one fewer app server: the cheapest way to afford the fix.
    const apps = g.sequence.nodes.find((n) => n.id === "app")!.params.instances!;
    const fixes = [apps - 1, apps].flatMap((instances) => {
      const x = tune(tune(g.sequence, "lb", { instances: 1 }), "app", { instances });
      return [...range(2, 12).map((shards) => tune(x, "db", { shards })), ...range(2, 6).map((replicas) => tune(x, "db", { replicas })), cached(x)];
    });
    for (const fix of fixes) for (const budget of [4000, 5000]) expect(s.testCases.flatMap((c) => failed(fix, c, budget)), `${JSON.stringify(fix.nodes.map((n) => n.params))}, ${budget}`).not.toEqual([]);
    expect(failed(g["sharded-sequence"], tc, 50_000)).not.toEqual([]);
  }, 300_000);

  it("is served by the app servers only because the test case says so", () => {
    const s = at(1);
    const [tc] = s.testCases;
    const snowflake = s.referenceSolutions.find((r) => r.id === "snowflake")!.graph;
    expect(unservedOps(snowflake, tc)).toEqual([]);
    const byDefault = { ...tc, load: { ...tc.load, operations: tc.load.operations.map((o) => ({ ...o, servedBy: undefined })) } };
    expect(unservedOps(snowflake, byDefault)).toHaveLength(1);
  });

  it("keeps each size's numbers in step in what the learner reads", () => {
    for (const size of [1, 2, 3]) {
      const s = at(size);
      const hidden = loadHidden(variantId(sliceId("unique-id-generator", "order-ids", "staff"), size));
      const tc = s.testCases[0];
      const rps = ids(tc).toLocaleString("en-GB");
      expect(s.simScale!.noteMd).toContain(rps);
      expect(tc.label).toContain(rps);
      const cost = tc.invariants.find((i) => i.kind === "monthly_cost_below")!;
      expect(hidden.facts.find((f) => f.id === "f_cost")!.answer).toContain(gbpMonth(cost.kind === "monthly_cost_below" ? cost.usd : NaN));
      expect(hidden.facts.find((f) => f.id === "f_peak")!.answer).toContain((ids(tc) * 10).toLocaleString("en-GB"));
    }
  });
});
