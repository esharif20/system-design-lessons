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
import { BREAK, breakingPoint } from "@/src/slices/sweep";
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
    // A larger primary to claim the drivers. Provisional: the simulator does not price a database's
    // concurrency yet, so this fix looks free. Check it against staff's budget once it does.
    fix: (g) => set(g, "db", { concurrency: 32 }),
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

  it.each(every)("breaks the reference, and the reference fix holds (variant %s)", async (v) => {
    const { cases, shift, graph } = load(v);
    expect(await markFix(graph, graph, cases, shift, run, name)).toMatchObject({ ok: false, broke: "shifted", check: { label: breaks } });
    // Every seed on the first three sizes, and one on the rest: the runs are long.
    for (const seed of every.indexOf(v) < 3 ? [1, 2, 3] : [1]) {
      const fixed = await markFix(graph, fix(graph), cases.map((tc) => ({ ...tc, seed })), shift, run, name);
      expect(fixed).toMatchObject({ ok: true, spare: [] });
      expect(fixed.changes).toHaveLength(shift.referenceDiff);
    }
  }, 60_000);

  it.each(wrong)("is not held by $why", async ({ fix: tried, verdict }) => {
    for (const v of every) {
      const { cases, shift, graph } = load(v);
      expect(await markFix(graph, tried(graph), cases, shift, run, name)).toMatchObject({ ok: false, ...verdict });
    }
  }, 60_000);

  it.each(every.slice(0, 3))("has one breaking point, whatever the seed (variant %s)", async (v) => {
    const { cases, graph } = load(v);
    const at: number[] = [];
    for (const seed of [1, 2, 3]) {
      const b = await breakingPoint(graph, cases.map((tc) => ({ ...tc, seed })), run);
      expect(b.at).not.toBeNull();
      at.push(b.at!);
    }
    expect(Math.min(...at)).toBeGreaterThan(BREAK.from);
    expect(Math.max(...at) - Math.min(...at)).toBeLessThanOrEqual(BREAK.step + 1e-9);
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
it.each(Array.from({ length: 9 }, (_, i) => i + 1))("ride-hailing's full design holds in most draws of the numbers (variant %i)", (v) => {
  const s = loadScenario(`slice.ride-hailing.stadium-requests.mid${v > 1 ? `@${v}` : ""}`);
  const graph = s.referenceSolutions.find((r) => r.id === "full-design")!.graph;
  for (const tc of s.testCases) expect(monteCarlo(graph, tc, { runs: 20, maxRequests: 4000 }).invariants.filter((i) => !i.pass), tc.label).toEqual([]);
}, 60_000);

// Play position has its bars here; its shift is lane b's (shifts.b.test.ts).
it.each([...PROBLEMS.map((p) => p.id), "slice.video-streaming.play-position"])("has a bar of its own at every level for every check: %s", (id) => {
  for (const r of loadHidden(`${id}.mid`).rubric) {
    expect(Object.keys(r.bars ?? {}).sort()).toEqual(["mid", "senior", "staff"]);
    expect(new Set(Object.values(r.bars!)).size).toBe(3);
    for (const b of Object.values(r.bars!)) expect(b).not.toMatch(/^(As|Also)\b|\b(mid|senior) level\b/);
  }
});
