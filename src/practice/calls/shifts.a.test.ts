// GH-109: the lane a shifts. Each must break the best reference on every variant, hold with a small fix
// that has real capacity to spare, and turn down the fix that only looks right.
import { describe, expect, it } from "vitest";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { simulate } from "@/src/sim/des";
import { BREAK, breakingPoint } from "@/src/slices/sweep";
import { markFix } from "./fix";

const VARIANTS = ["", "@2", "@3"];
const run = async (g: DesignGraph, tc: TestCase, maxRequests: number) => simulate(g, tc, { maxRequests });
const name = (id: string) => id;
const more = (g: DesignGraph, id: string, by: Record<string, number>): DesignGraph => ({
  ...g,
  nodes: g.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, ...Object.fromEntries(Object.entries(by).map(([k, v]) => [k, (n.params[k as keyof typeof n.params] ?? 1) + v])) } } : n)),
});

type Fix = (g: DesignGraph) => DesignGraph;
const SHIFTS: { id: string; best: string; fix: Fix; wrong: { why: string; fix: Fix } }[] = [
  {
    id: "unique-id-generator.order-ids",
    best: "snowflake",
    // Servers that share nothing: more of them make more IDs.
    fix: (g) => more(g, "app", { instances: 4 }),
    wrong: { why: "more load balancers leave the order servers as busy as before", fix: (g) => more(g, "lb", { instances: 2 }) },
  },
];

describe.each(SHIFTS)("the shift on $id", ({ id, best, fix, wrong }) => {
  const at = (v: string) => {
    const s = loadScenario(`slice.${id}.mid${v}`);
    return { s, shift: s.shift!, g: s.referenceSolutions.find((r) => r.id === best)!.graph };
  };

  it.each(VARIANTS)("breaks the best reference, and the small fix holds on seeds 1 to 3 (variant %s)", async (v) => {
    const { s, shift, g } = at(v);
    const broken = await markFix(g, g, s.testCases, shift, run, name);
    expect(broken).toMatchObject({ ok: false, broke: "shifted", check: { label: expect.any(String) } });
    for (const seed of [1, 2, 3]) {
      const fixed = await markFix(g, fix(g), s.testCases.map((tc) => ({ ...tc, seed })), shift, run, name);
      expect(fixed, `seed ${seed}`).toMatchObject({ ok: true, spare: [] });
      expect(fixed.changes).toHaveLength(shift.referenceDiff);
    }
  }, 60_000);

  it.each(VARIANTS)(`is not held by the wrong fix: ${wrong.why} (variant %s)`, async (v) => {
    const { s, shift, g } = at(v);
    expect(await markFix(g, wrong.fix(g), s.testCases, shift, run, name)).toMatchObject({ ok: false, broke: "shifted" });
  }, 60_000);

  it("has a breaking point that stays within one step across seeds 1 to 3", async () => {
    const { s, g } = at("");
    const found = [];
    for (const seed of [1, 2, 3]) found.push(await breakingPoint(g, s.testCases.map((tc) => ({ ...tc, seed })), run));
    const xs = found.map((b) => b.at);
    expect(xs).not.toContain(null);
    expect(Math.max(...(xs as number[])) - Math.min(...(xs as number[])), xs.join()).toBeLessThanOrEqual(BREAK.step + 1e-9);
    for (const b of found) expect(b.point.failed).not.toBeNull();
  }, 60_000);
});
