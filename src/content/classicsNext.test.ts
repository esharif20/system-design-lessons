// GH-101: sharding, the metrics pipeline and search autocomplete at the request budgets practice
// really uses: 4,000 (the run drawer), 5,000 (the pass mark and build mode) and 50,000 (server
// grading). At each size the reference passes, the tempting design fails, and the previous rung's
// fix fails however far it is turned up. The gate's numbers held at 200,000 requests only for
// the queue designs (a short run never builds a backlog), so these cells run steady load that
// outpaces the one database from the first second, and bound the queue's lag at 250 ms.
import { describe, expect, it, vi } from "vitest";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { simulate } from "@/src/sim/des";
import { variantId } from "@/src/scenario/variants/core";
import { loadScenario } from "./index";
import { sliceId } from "./slices";

vi.mock("server-only", () => ({}));
const { loadHidden } = await import("./hidden");

const BUDGETS = [4000, 5000, 50_000];
const SEEDS = [1, 2, 3];
const failed = (g: DesignGraph, tc: TestCase, maxRequests: number, seed = tc.seed) => simulate(g, tc, { maxRequests, seed }).invariants.filter((i) => !i.pass).map((i) => i.id);

const tune = (g: DesignGraph, id: string, params: Record<string, number>): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, ...params } } : n)) });
// One load balancer and each app count: the cheapest way to afford the fix.
const trimmed = (g: DesignGraph, apps: number[]) => apps.map((instances) => tune(tune(g, "lb", { instances: 1 }), "app", { instances }));
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

type Graphs = Record<string, DesignGraph>;
const CLASSICS = [
  {
    product: "consistent-hashing", slice: "write-wall", lesson: "save_p99", reference: "sharded", tempting: "replicas", previous: "queued",
    // More replicas; the queue turned up to more consumers and writers; one shared cache is not drawn (the saves are writes).
    fixes: (g: Graphs) => [
      ...trimmed(g.replicas, [4, 6, 8]).flatMap((x) => range(2, 10).map((replicas) => tune(x, "db", { replicas }))),
      ...trimmed(g.queued, [4, 6, 8]).flatMap((x) => [[8, 1], [16, 4], [32, 8], [64, 16]].map(([consumers, instances]) => tune(tune(x, "q", { consumers, partitions: 16 }), "wk", { instances }))),
    ],
  },
  {
    product: "metrics-monitoring", slice: "flush-burst", lesson: "ingest_p99", reference: "write-store", tempting: "postgres", previous: "queued",
    fixes: (g: Graphs) => [
      ...trimmed(g.postgres, [4, 6, 9]).flatMap((x) => range(2, 12).map((shards) => tune(x, "db", { shards }))),
      ...trimmed(g.queued, [4, 6, 9]).flatMap((x) => [[8, 1], [16, 4], [32, 8], [64, 16]].map(([consumers, instances]) => tune(tune(x, "q", { consumers, partitions: 16 }), "wk", { instances }))),
    ],
  },
  {
    product: "search-autocomplete", slice: "keystroke-storm", lesson: "suggest_p99", reference: "edge", tempting: "every-keystroke", previous: "redis",
    fixes: (g: Graphs) => [
      ...trimmed(g.redis, [3, 4, 5, 6, 7, 8]).flatMap((x) => range(1, 8).map((shards) => tune(x, "es", { shards }))),
      ...trimmed(g["every-keystroke"], [3, 4, 5, 6, 7, 8]).flatMap((x) => range(1, 8).map((shards) => tune(x, "es", { shards }))),
    ],
  },
] as const;

describe.each(CLASSICS)("$product", ({ product, slice, lesson, reference, tempting, previous, fixes }) => {
  const at = (seed: number) => loadScenario(variantId(sliceId(product, slice, "mid"), seed));

  it.each([1, 2, 3])("size %i: the reference passes, the tempting design fails and no fix passes", (size) => {
    const s = at(size);
    const graphs = Object.fromEntries(s.referenceSolutions.map((r) => [r.id, r.graph])) as Graphs;
    const [tc] = s.testCases;
    for (const budget of BUDGETS) {
      for (const seed of SEEDS) expect(failed(graphs[reference], tc, budget, seed), `reference, ${budget} requests, seed ${seed}`).toEqual([]);
      expect(failed(graphs[tempting], tc, budget), `tempting, ${budget}`).toContain(lesson);
    }
    for (const g of fixes(graphs)) {
      for (const budget of [4000, 5000]) expect(failed(g, tc, budget), `${JSON.stringify(g.nodes.map((n) => n.params))}, ${budget}`).not.toEqual([]);
    }
    expect(failed(graphs[previous], tc, 50_000)).not.toEqual([]);
  }, 300_000);

  it("keeps each size's numbers in step in what the learner reads", () => {
    for (const seed of [1, 2, 3]) {
      const s = at(seed);
      const hidden = loadHidden(variantId(sliceId(product, slice, "staff"), seed));
      const tc = s.testCases[0];
      expect(s.simScale!.noteMd).toContain((tc.schedule?.[0].rps ?? tc.load.rps).toLocaleString("en-GB"));
      const cost = tc.invariants.find((i) => i.kind === "monthly_cost_below")!;
      expect(hidden.facts.find((f) => f.id === "f_cost")!.answer).toContain(`$${cost.kind === "monthly_cost_below" && cost.usd.toLocaleString("en-GB")}`);
    }
  });
});

describe("sharding", () => {
  // The sim spreads load evenly over shards, so the hot-key half is asked as a pick.
  it("asks one busy key against an even spread as a pick, and says what the run cannot show", () => {
    const hidden = loadHidden(sliceId("consistent-hashing", "write-wall", "staff"));
    expect(hidden.followUps.map((f) => f.id)).toContain("fu_hot");
    const s = loadScenario(sliceId("consistent-hashing", "write-wall", "mid"));
    expect(s.pairs.map((p) => p.id)).toEqual(["hash-or-range"]);
    expect(s.simScale!.noteMd).toContain("evenly over shards");
  });
});
