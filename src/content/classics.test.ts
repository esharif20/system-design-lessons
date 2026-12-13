// GH-100: the classic slices at the request budgets practice really uses: 4,000 (the run drawer),
// 5,000 (the pass mark and build mode) and 50,000 (server grading). At each size the reference
// passes, the tempting design fails, and the previous rung's fix fails however far it is turned up.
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

// The design with one node's params replaced.
const tune = (g: DesignGraph, id: string, params: Record<string, number>): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, ...params } } : n)) });
// One load balancer and each app count: the cheapest way to afford the fix.
const trimmed = (g: DesignGraph, apps: number[]) => apps.map((instances) => tune(tune(g, "lb", { instances: 1 }), "app", { instances }));

const CLASSICS = [
  { product: "url-shortener", slice: "redirect-storm", lesson: "redirect_p99", reference: "full-design", tempting: "every-read", fixes: (g: DesignGraph) => trimmed(g, [4, 5, 6, 7]).flatMap((x) => [2, 3, 4].map((replicas) => tune(x, "db", { replicas }))) },
  // GH-106: the disguised twin must carry the same proof, under the same seeds and sizes.
  { product: "player-profiles", slice: "launch-night", lesson: "lookup_p99", reference: "full-design", tempting: "every-read", fixes: (g: DesignGraph) => trimmed(g, [4, 5, 6, 7]).flatMap((x) => [2, 3, 4].map((replicas) => tune(x, "db", { replicas }))) },
  { product: "rate-limiter", slice: "runaway-client", lesson: "normal_p99", reference: "full-design", tempting: "no-limit", fixes: (g: DesignGraph) => trimmed(g, [4, 6, 8, 10, 14, 22]).flatMap((x) => [x, tune(x, "db", { replicas: 4 })]) },
  { product: "notifications", slice: "sale-email", lesson: "send_p99", reference: "full-design", tempting: "inline", fixes: (g: DesignGraph) => trimmed(g, [2, 3, 4, 5]).flatMap((x) => [2, 3, 4, 5].map((shards) => tune(x, "db", { shards }))) },
] as const;

describe.each(CLASSICS)("$product", ({ product, slice, lesson, reference, tempting, fixes }) => {
  const at = (seed: number) => loadScenario(variantId(sliceId(product, slice, "mid"), seed));

  it.each([1, 2, 3])("size %i: the reference passes, the tempting design fails and no fix passes", (size) => {
    const s = at(size);
    const graph = (id: string) => s.referenceSolutions.find((r) => r.id === id)!.graph;
    const [tc] = s.testCases;
    for (const budget of BUDGETS) {
      for (const seed of SEEDS) expect(failed(graph(reference), tc, budget, seed), `reference, ${budget} requests, seed ${seed}`).toEqual([]);
      expect(failed(graph(tempting), tc, budget), `tempting, ${budget}`).toContain(lesson);
    }
    // The short runs are where a fix would slip through; the server's agrees on the authored seed.
    // Every case counts: replicas can take the lookups, and still lose the logins in an outage (GH-116).
    for (const g of fixes(graph(tempting))) {
      for (const budget of [4000, 5000]) expect(s.testCases.flatMap((c) => failed(g, c, budget)), `${JSON.stringify(g.nodes.map((n) => n.params))}, ${budget}`).not.toEqual([]);
    }
    expect(s.testCases.flatMap((c) => failed(graph(s.referenceSolutions.find((r) => r.rank === 2)!.id), c, 50_000))).not.toEqual([]);
  }, 120_000);

  it("keeps each size's numbers in step in what the learner reads", () => {
    for (const seed of [1, 2, 3]) {
      const s = at(seed);
      const hidden = loadHidden(variantId(sliceId(product, slice, "staff"), seed));
      expect(s.simScale!.noteMd).toContain((s.testCases[0].schedule?.[0].rps ?? s.testCases[0].load.rps).toLocaleString("en-GB"));
      const cost = s.testCases[0].invariants.find((i) => i.kind === "monthly_cost_below")!;
      expect(hidden.facts.find((f) => f.id === "f_cost")!.answer).toContain(gbpMonth(cost.kind === "monthly_cost_below" ? cost.usd : NaN));
    }
  });
});

describe("rate limiter", () => {
  it.each([1, 2, 3])("states the load it runs, and the one limiter has room for the loop doubled (size %i)", (size) => {
    const id = variantId(sliceId("rate-limiter", "runaway-client", "mid"), size);
    const s = loadScenario(id);
    const says = (fact: string) => loadHidden(id).facts.find((f) => f.id === fact)!.answer;
    const [storm, doubled] = s.testCases;
    const rate = (op: string) => storm.load.rps * storm.load.operations.find((o) => o.name === op)!.share;
    const words = (n: number) => (Math.round(n / 500) * 500).toLocaleString("en-GB"); // "about": to the nearest 500
    expect(says("f_noisy")).toContain(`About ${words(rate("noisy"))} `);
    expect(says("f_normal")).toContain(`About ${words(rate("normal"))} `);
    expect(says("f_normal")).toContain(`${storm.load.operations.find((o) => o.name === "normal")!.clients} clients`);
    const full = s.referenceSolutions.find((r) => r.id === "full-design")!.graph;
    expect(simulate(full, doubled, { maxRequests: 50_000 }).nodes.find((n) => n.id === "rl")!.utilisation).toBeLessThan(0.95);
  });
  // The sim's limiter always counts each client apart here, so one limit for everyone is asked as a pick.
  it("asks per client against global as a pick, at senior and up", () => {
    const hidden = loadHidden(sliceId("rate-limiter", "runaway-client", "senior"));
    expect(hidden.followUps.map((f) => f.id)).toContain("fu_pick");
    expect(loadScenario(sliceId("rate-limiter", "runaway-client", "mid")).pairs.map((p) => p.id)).toEqual(["per-client-or-global"]);
  });
});
