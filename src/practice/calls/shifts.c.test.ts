// GH-111: the shifts for ticketing and ride hailing. Each breaks the best reference on
// every variant, and a real fix of the reference size holds it.
import { describe, expect, it } from "vitest";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { loadHidden } from "@/src/content/hidden";
import { VARIANTS } from "@/src/scenario/variants";
import { variantCount } from "@/src/scenario/variants/core";
import { monteCarlo } from "@/src/sim";
import { simulate } from "@/src/sim/des";
import { opRate } from "@/src/slices/patch";
import { oneBreak } from "@/src/slices/oneBreak";
import { BREAK } from "@/src/slices/sweep";
import { markFix, shiftCases } from "./fix";

const run = async (g: DesignGraph, tc: TestCase, maxRequests: number) => simulate(g, tc, { maxRequests });
const name = (id: string) => id;
const set = (g: DesignGraph, id: string, params: Record<string, number>): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, ...params } } : n)) });

type Problem = {
  id: string;
  reference: string;
  breaks: string; // the check the shift fails
  fix: (g: DesignGraph) => DesignGraph;
  wrong: { why: string; fix: (g: DesignGraph) => DesignGraph; verdict: object }[];
};
const PROBLEMS: Problem[] = [
  {
    id: "slice.ticketing.event-page",
    reference: "full-design",
    breaks: "app can't keep up: work arrives faster than it finishes",
    // The cache answers the map, but every read still passes through the service.
    // Sized for the second wave: at twice the rush, 28 servers are 183% busy with the largest crowd.
    fix: (g) => set(g, "app", { instances: 56 }),
    wrong: [
      { why: "a bigger cache", fix: (g) => set(g, "cache", { instances: 4 }), verdict: { broke: "shifted", check: { busy: { nodeId: "app" } } } },
    ],
  },
  {
    id: "slice.ride-hailing.stadium-requests",
    reference: "full-design",
    breaks: "Queue lag p99 under 60000 ms",
    // A larger primary to claim the drivers, and no larger than it has to be: 32 is over staff's budget
    // with the largest crowd.
    fix: (g) => set(g, "db", { concurrency: 20 }),
    wrong: [
      { why: "more consumers in front of a full database", fix: (g) => set(g, "queue", { consumers: (g.nodes.find((n) => n.id === "queue")!.params as { consumers: number }).consumers + 16 }), verdict: { broke: "shifted", check: { label: "Queue lag p99 under 60000 ms" } } },
      { why: "a limit that turns the crowd away", fix: (g) => set(g, "limit", { rps: 6000 }), verdict: { broke: "original" } },
    ],
  },
];

describe.each(PROBLEMS)("$id", ({ id, reference, breaks, fix, wrong }) => {
  const load = (v: string) => {
    const s = loadScenario(`${id}.mid${v}`);
    return { cases: s.testCases, shift: s.shift!, graph: s.referenceSolutions.find((r) => r.id === reference)!.graph };
  };

  // A learner can be given any variant, not only the first three.
  const every = Array.from({ length: variantCount(VARIANTS[`${id}.mid`]) }, (_, i) => (i ? `@${i + 1}` : ""));

  it("moves one operation and leaves the others alone", () => {
    const { cases, shift } = load("");
    const [now] = shiftCases(cases, shift);
    for (const o of cases[0].load.operations) expect(opRate(now, o.name)).toBeCloseTo(opRate(cases[0], o.name) * (o.name === shift.op ? shift.factor : 1));
  });

  it.each(every)("breaks the reference (variant %s)", async (v) => {
    const { cases, shift, graph } = load(v);
    expect(await markFix(graph, graph, cases, shift, run, name)).toMatchObject({ ok: false, broke: "shifted", check: { label: breaks } });
  }, 60_000);
  // Every seed on the first size, and one on the rest: the runs are long.
  it.each([...every.map((v) => ({ v, seed: 1 })), { v: "", seed: 2 }, { v: "", seed: 3 }])("is mended by the reference fix (variant $v, seed $seed)", async ({ v, seed }) => {
    const { cases, shift, graph } = load(v);
    const fixed = await markFix(graph, fix(graph), cases.map((tc) => ({ ...tc, seed })), shift, run, name);
    expect(fixed).toMatchObject({ ok: true, spare: [] });
    expect(fixed.changes).toHaveLength(shift.referenceDiff);
  }, 60_000);

  it.each(wrong.flatMap((w) => every.map((v) => ({ ...w, v }))))("is not held by $why (variant $v)", async ({ fix: tried, verdict, v }) => {
    const { cases, shift, graph } = load(v);
    expect(await markFix(graph, tried(graph), cases, shift, run, name)).toMatchObject({ ok: false, ...verdict });
  }, 60_000);

  it.each(every.slice(0, 3))("has one breaking point, whatever the seed (variant %s)", async (v) => {
    const { cases, graph } = load(v);
    const b = await oneBreak(graph, cases, run);
    expect(b.at).toBeGreaterThan(BREAK.from);
    expect(b.strays).toEqual([]);
  }, 60_000);
});

it("ride hailing's shift says the factor it uses, on every variant and level", () => {
  const SAYS: Record<number, RegExp> = { 3.5: /^Three and a half times as many/, 3: /^Three times as many/, 2.5: /^Two and a half times as many/, 2: /^Twice as many/ };
  for (const level of ["mid", "senior", "staff"]) for (let v = 1; v <= 9; v++) {
    const { shift } = loadScenario(`slice.ride-hailing.stadium-requests.${level}${v > 1 ? `@${v}` : ""}`);
    expect(shift!.label).toMatch(SAYS[shift!.factor]);
    expect(shift!.id).toBe(`requests-x${shift!.factor}`);
  }
});

// The short runs Monte Carlo makes once hid a backlog that took more than a minute to clear.
// Staff is the level with a budget, and a larger primary is paid for.
it.each(Array.from({ length: 9 }, (_, i) => i + 1))("ride-hailing's shift is mended inside staff's budget (variant %i)", async (v) => {
  const { fix } = PROBLEMS.find((p) => p.id === "slice.ride-hailing.stadium-requests")!;
  const s = loadScenario(`slice.ride-hailing.stadium-requests.staff${v > 1 ? `@${v}` : ""}`);
  const graph = s.referenceSolutions.find((r) => r.id === "full-design")!.graph;
  expect(s.testCases.every((tc) => tc.invariants.some((i) => i.kind === "monthly_cost_below"))).toBe(true);
  const bill = (g: DesignGraph) => simulate(g, s.testCases[0], { maxRequests: 1000 }).monthlyCostUsd;
  expect(bill(fix(graph))).toBeGreaterThan(bill(graph));
  expect(await markFix(graph, fix(graph), s.testCases, s.shift!, run, name)).toMatchObject({ ok: true, spare: [] });
}, 60_000);

// One crowd for each size of database, the largest that gets it, in the two cases that wait the longest.
it.each([2, 3, 6, 9].flatMap((v) => ["tap-again", "slow-store"].map((id) => ({ v, id }))))("ride-hailing's full design holds in most draws of the numbers (variant $v, $id)", ({ v, id }) => {
  const s = loadScenario(`slice.ride-hailing.stadium-requests.mid${v > 1 ? `@${v}` : ""}`);
  const graph = s.referenceSolutions.find((r) => r.id === "full-design")!.graph;
  const tc = s.testCases.find((x) => x.id === id)!;
  expect(monteCarlo(graph, tc, { runs: 20, maxRequests: 4000 }).invariants.filter((i) => !i.pass), tc.label).toEqual([]);
}, 60_000);

// Play position has its bars here; its shift is lane b's (shifts.b.test.ts).
it.each([...PROBLEMS.map((p) => p.id), "slice.video-streaming.play-position"])("has a bar of its own at every level for every check: %s", (id) => {
  for (const r of loadHidden(`${id}.mid`).rubric) {
    expect(Object.keys(r.bars ?? {}).sort()).toEqual(["mid", "senior", "staff"]);
    expect(new Set(Object.values(r.bars!)).size).toBe(3);
    for (const b of Object.values(r.bars!)) expect(b).not.toMatch(/^(As|Also)\b|\b(mid|senior) level\b/);
  }
});
