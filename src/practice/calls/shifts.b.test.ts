// GH-110: lane b's shifts. Each one breaks the best reference on every size, and one change mends it.
import { describe, expect, it } from "vitest";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { loadHidden } from "@/src/content/hidden";
import { simulate } from "@/src/sim/des";
import { opRate } from "@/src/slices/patch";
import { BREAK, breakingPoint } from "@/src/slices/sweep";
import { markFix, shiftCases } from "./fix";

const run = async (g: DesignGraph, tc: TestCase, maxRequests: number) => simulate(g, tc, { maxRequests });
const name = (id: string) => id;
const seeded = (cases: readonly TestCase[], seed: number) => cases.map((tc) => ({ ...tc, seed }));
const tune = (g: DesignGraph, id: string, params: Record<string, number>): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, ...params } } : n)) });

const SHIFTS = [
  {
    id: "slice.ai-assistant.model-bill.mid", best: "routed", other: "hard",
    breaks: "Simple: p99 under 3000 ms",
    // Shorter simple answers free the small model's calls in flight sooner, and cost less.
    fix: (g: DesignGraph) => tune(g, "small", { outputTokens: 50 }),
    // A higher limit clears the line but pays full price for every extra answer.
    wrong: (g: DesignGraph) => tune(g, "small", { concurrency: 100 }),
    wrongBreaks: /^Costs under /,
  },
  {
    id: "slice.player-profiles.launch-night.mid", best: "hot-first", other: "lookup",
    breaks: "Lookup: p99 under 20 ms",
    // A store that appends takes the registrations that a commit to disk cannot.
    fix: (g: DesignGraph): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === "db" ? { ...n, profile: "cassandra" } : n)) }),
    // More cache does nothing for writes.
    wrong: (g: DesignGraph) => tune(g, "cache", { instances: 2 }),
    wrongBreaks: /^Lookup: p99 under 20 ms$/,
  },
];

describe.each(SHIFTS)("$id", ({ id, best, other, breaks, fix, wrong, wrongBreaks }) => {
  const at = (v: string) => {
    const s = loadScenario(id + v);
    return { s, shift: s.shift!, g: s.referenceSolutions.find((r) => r.id === best)!.graph };
  };
  it("scales its own operation and leaves the other alone", () => {
    const { s, shift } = at("");
    const [now] = shiftCases(s.testCases, shift);
    expect(opRate(now, shift.op)).toBeCloseTo(shift.factor * opRate(s.testCases[0], shift.op));
    expect(opRate(now, other)).toBeCloseTo(opRate(s.testCases[0], other));
  });
  it.each(["", "@2", "@3"])("breaks the reference, and one change is enough (variant %s)", async (v) => {
    const { s, shift, g } = at(v);
    expect(await markFix(g, g, s.testCases, shift, run, name)).toMatchObject({ ok: false, broke: "shifted", check: { label: breaks } });
    for (const seed of [1, 2, 3]) {
      const fixed = await markFix(g, fix(g), seeded(s.testCases, seed), shift, run, name);
      expect(fixed).toMatchObject({ ok: true, spare: [] });
      expect(fixed.changes).toHaveLength(shift.referenceDiff);
    }
  }, 60_000);
  it.each(["", "@2", "@3"])("rejects the plausible wrong fix (variant %s)", async (v) => {
    const { s, shift, g } = at(v);
    expect(await markFix(g, wrong(g), s.testCases, shift, run, name)).toMatchObject({ ok: false, broke: "shifted", check: { label: expect.stringMatching(wrongBreaks) } });
  }, 60_000);
  it("breaks at the same load, within one step, on seeds 1 to 3", async () => {
    const { s, g } = at("");
    const xs: number[] = [];
    for (const seed of [1, 2, 3]) {
      const b = await breakingPoint(g, seeded(s.testCases, seed), run);
      expect(b.point.failed).not.toBeNull();
      xs.push(b.at!);
    }
    expect(Math.min(...xs)).toBeGreaterThan(BREAK.from);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(BREAK.step + 1e-9);
  }, 60_000);
});

describe("level bars", () => {
  it.each(["metrics-monitoring.flush-burst", "search-autocomplete.prefix-surge", "ai-assistant.model-bill", "player-profiles.launch-night"])("%s has three different bars on every rubric item", (p) => {
    for (const r of loadHidden(`slice.${p}.mid`).rubric) {
      const bars = [r.bars?.mid, r.bars?.senior, r.bars?.staff];
      expect(bars.every(Boolean), r.id).toBe(true);
      expect(new Set(bars).size, r.id).toBe(3);
    }
  });
});
