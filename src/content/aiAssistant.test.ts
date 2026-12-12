// GH-102: the AI assistant's model bill at the request budgets practice really uses: 4,000 (the run
// drawer), 5,000 (the pass mark and build mode) and 50,000 (server grading). The busiest hour is 20
// to 30 questions a second, so a minute's run is under 2,000 requests and every budget runs it whole.
// At each size routing passes, the large model for everything fails on the bill, and no earlier fix
// (a cache, a queue, a limiter, more calls in flight, a mid-sized model) passes.
import { gbpMonth } from "@/src/contracts/money";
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
const profile = (g: DesignGraph, id: string, p: string): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, profile: p } : n)) });

const at = (seed: number) => loadScenario(variantId(sliceId("ai-assistant", "model-bill", "mid"), seed));
const graphs = (s: ReturnType<typeof at>) => Object.fromEntries(s.referenceSolutions.map((r) => [r.id, r.graph])) as Record<string, DesignGraph>;

// The fixes a learner reaches for before routing, built from the slice's own designs.
function fixes(g: Record<string, DesignGraph>): [string, DesignGraph][] {
  const one = g["one-model"];
  const queued: DesignGraph = {
    ...one,
    nodes: [...one.nodes, { id: "q", type: "queue", profile: "kafka", params: { partitions: 3, consumers: 50 } }, { id: "wk", type: "worker", profile: "go", params: { instances: 2, serviceMs: 1 } }],
    edges: [
      ...one.edges.filter((e) => e.to !== "big"),
      ...([["app", "q"], ["q", "wk"], ["wk", "big"]] as const).map(([from, to]) => ({ id: `e_${from}_${to}`, from, to, protocol: "http1_json" as const, fanout: 1, order: 0, async: false })),
    ],
  };
  return [
    // The provider raises its limit: the line goes, the 4.5 s answers and the bill stay.
    ...[100, 200, 400].map((concurrency) => [`one model, ${concurrency} in flight`, tune(one, "big", { concurrency })] as [string, DesignGraph]),
    ["Haiku for everything", profile(one, "big", "claude_haiku")],
    ["Haiku for simple, Sonnet for hard", profile(g["full-design"], "small", "claude_haiku")],
    ...[1, 2, 4].map((instances) => [`answer cache x${instances}`, tune(g["answer-cache"], "cache", { instances })] as [string, DesignGraph]),
    ["queue before the large model", queued],
  ];
}

describe("ai assistant, the model bill", () => {
  it.each([1, 2, 3])("size %i: routing passes, the large model for everything fails on the bill, no earlier fix passes", (size) => {
    const s = at(size);
    const g = graphs(s);
    const [tc] = s.testCases;
    for (const budget of BUDGETS) {
      for (const seed of SEEDS) {
        expect(failed(g["full-design"], tc, budget, seed), `full design, ${budget} requests, seed ${seed}`).toEqual([]);
        expect(failed(g["one-model"], tc, budget, seed), `one model, ${budget}, seed ${seed}`).toContain("budget");
      }
    }
    for (const [name, fix] of fixes(g)) {
      for (const budget of [4000, 5000]) for (const seed of SEEDS) expect(failed(fix, tc, budget, seed), `${name}, ${budget}, seed ${seed}`).not.toEqual([]);
    }
    expect(failed(g["answer-cache"], tc, 50_000)).toContain("simple_p99");
  }, 120_000);

  // The run cannot judge an answer, so the cell takes f_quality as given: a hard question needs the
  // large model (Operation.profiles), and the small model for everything fails as unanswered.
  it.each(SEEDS)("size %i: fails the small model for everything on hard questions, and says the run cannot judge answers", (size) => {
    const s = at(size);
    const g = graphs(s);
    const [tc] = s.testCases;
    for (const budget of BUDGETS) expect(failed(profile(g["full-design"], "big", "gemini_flash_lite"), tc, budget), `${budget}`).toEqual(expect.arrayContaining(["hard_p99", "errors"]));
    expect(failed(profile(g["full-design"], "big", "claude_haiku"), tc, 5000)).toContain("hard_p99");
    expect(simulate(profile(g["full-design"], "big", "gemini_flash_lite"), tc, { maxRequests: 5000 }).warnings.some((w) => w.startsWith("unserved: hard stops at big"))).toBe(true);
    expect(s.referenceSolutions.find((r) => r.id === "full-design")!.whyMd).toMatch(/cannot judge/);
    expect(s.pairs.map((p) => [p.id, p.flipFact])).toEqual([["route-or-small", "f_quality"]]);
    expect(loadHidden(sliceId("ai-assistant", "model-bill", "mid")).followUps.map((f) => f.id)).toContain("fu_quality");
  });

  it("keeps each size's numbers in step in what the learner reads", () => {
    for (const seed of SEEDS) {
      const s = at(seed);
      const hidden = loadHidden(variantId(sliceId("ai-assistant", "model-bill", "staff"), seed));
      const tc = s.testCases[0];
      const questions = tc.load.rps * tc.load.operations.filter((o) => o.name === "simple" || o.name === "hard").reduce((t, o) => t + o.share, 0);
      expect(s.simScale!.noteMd).toContain(`${questions} questions`);
      for (const c of s.testCases) expect(c.label).toContain(`${questions} questions`);
      expect(hidden.facts.find((f) => f.id === "f_peak")!.answer).toContain(`${questions} questions`);
      const cost = tc.invariants.find((i) => i.kind === "monthly_cost_below")!;
      expect(hidden.facts.find((f) => f.id === "f_cost")!.answer).toContain(gbpMonth(cost.kind === "monthly_cost_below" ? cost.usd : NaN));
    }
  });
});
