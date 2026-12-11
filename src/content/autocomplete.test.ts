// GH-101: search autocomplete at the request budgets practice really uses: 4,000 (the run drawer),
// 5,000 (the pass mark and build mode) and 50,000 (server grading). At each size the reference passes
// on three seeds, the tempting design fails the lesson check, and the previous rung's fix (Redis in
// front of the index, the link shortener's answer) fails however many app servers and shards it gets.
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

const product = "search-autocomplete";
const slice = "prefix-surge";
const at = (size: number) => loadScenario(variantId(sliceId(product, slice, "mid"), size));

describe("search autocomplete", () => {
  it.each([1, 2, 3])("size %i: the reference passes, the tempting design fails and no Redis-only fix passes", (size) => {
    const s = at(size);
    const graph = (id: string) => s.referenceSolutions.find((r) => r.id === id)!.graph;
    const [tc] = s.testCases;
    for (const budget of BUDGETS) {
      for (const seed of SEEDS) expect(failed(graph("edge-cache"), tc, budget, seed), `reference, ${budget} requests, seed ${seed}`).toEqual([]);
      expect(failed(graph("every-keystroke"), tc, budget), `tempting, ${budget}`).toContain("suggest_p99");
      // The previous rung's fix, turned up: more app servers and more index shards. The margin over the
      // reference is thin by design (about $110 a month at the shortest run), so the sweep is wide.
      for (const apps of [1, 2, 3, 4, 5, 6]) {
        for (const shards of [1, 2, 3, 4, 5, 6]) {
          const g = tune(tune(graph("redis-in-front"), "app", { instances: apps }), "idx", { shards });
          expect(failed(g, tc, budget), `redis only, ${apps} apps, ${shards} shards, ${budget}`).not.toEqual([]);
        }
      }
    }
    expect(failed(graph("redis-in-front"), tc, 50_000)).not.toEqual([]);
  }, 300_000);

  it("keeps each size's numbers in step in what the learner reads", () => {
    for (const size of [1, 2, 3]) {
      const s = at(size);
      const hidden = loadHidden(variantId(sliceId(product, slice, "staff"), size));
      expect(s.simScale!.noteMd).toContain(s.testCases[0].load.rps.toLocaleString("en-GB"));
      expect(hidden.facts.find((f) => f.id === "f_peak")!.answer).toContain((s.testCases[0].load.rps * 10).toLocaleString("en-GB"));
      const cost = s.testCases[0].invariants.find((i) => i.kind === "monthly_cost_below")!;
      expect(hidden.facts.find((f) => f.id === "f_cost")!.answer).toContain(`$${cost.kind === "monthly_cost_below" && cost.usd.toLocaleString("en-GB")}`);
    }
  });
});
