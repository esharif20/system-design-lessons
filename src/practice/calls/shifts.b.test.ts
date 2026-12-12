// GH-110: lane b's shifts. Each one breaks the best reference on every size, and a small fix mends it.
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
    id: "slice.search-autocomplete.prefix-surge.mid", best: "edge-cache", other: "log_query",
    breaks: /^idx can't keep up/,
    // A second index shard takes the misses; giving up an idle suggest server keeps it in budget.
    fix: (g: DesignGraph) => tune(tune(g, "idx", { shards: 2 }), "app", { instances: 2 }),
    // The suggest service was never the busy box.
    wrong: (g: DesignGraph) => tune(g, "app", { instances: 4 }),
    wrongBreaks: /^idx can't keep up/,
  },
  {
    id: "slice.ai-assistant.model-bill.mid", best: "routed", other: "hard",
    breaks: /^Simple: p99 under 3000 ms$/,
    // Shorter simple answers free the small model's calls in flight sooner, and cost less.
    fix: (g: DesignGraph) => tune(g, "small", { outputTokens: 50 }),
    // A higher limit clears the line but pays full price for every extra answer.
    wrong: (g: DesignGraph) => tune(g, "small", { concurrency: 100 }),
    wrongBreaks: /^Costs under /,
  },
  {
    id: "slice.player-profiles.launch-night.mid", best: "full-design", other: "lookup",
    breaks: /^(Queue lag p99 under 2000 ms$|(queue|streaks) can't keep up)/,
    // The queue keeps the logins safe, but only more workers count them any faster.
    fix: (g: DesignGraph) => tune(g, "streaks", { instances: 8 }),
    // More partitions hold more logins and count no more of them.
    wrong: (g: DesignGraph) => tune(g, "queue", { partitions: 8 }),
    wrongBreaks: /^(Queue lag p99 under 2000 ms$|(queue|streaks) can't keep up)/,
  },
  {
    id: "slice.consistent-hashing.write-wall.mid", best: "full-design", other: "load",
    breaks: /^(Save: p99 under 100 ms$|db can't keep up)/,
    // Half as many shards again for half as many saves again.
    fix: (g: DesignGraph) => tune(g, "db", { shards: Math.ceil(1.5 * g.nodes.find((n) => n.id === "db")!.params.shards!) }),
    // Copies repeat every save, so they free the primaries of the few loads and nothing else.
    wrong: (g: DesignGraph) => tune(g, "db", { replicas: 1 }),
    wrongBreaks: /^(Save: p99 under 100 ms$|db can't keep up|Costs under )/,
  },
  {
    id: "slice.video-streaming.play-position.staff", best: "cache-and-log", other: "resume",
    breaks: /^(Save position: p99 under 100 ms$|app can't keep up)/,
    // Twice the saves, twice the servers that take them; the log and its writers have room.
    fix: (g: DesignGraph) => tune(g, "app", { instances: 2 * g.nodes.find((n) => n.id === "app")!.params.instances! }),
    // The log was never the busy box.
    wrong: (g: DesignGraph) => tune(g, "queue", { consumers: 256 }),
    wrongBreaks: /^(Save position: p99 under 100 ms$|app can't keep up)/,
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
  it.each(["", "@2", "@3"])("breaks the reference, and the reference fix is enough (variant %s)", async (v) => {
    const { s, shift, g } = at(v);
    expect(await markFix(g, g, s.testCases, shift, run, name)).toMatchObject({ ok: false, broke: "shifted", check: { label: expect.stringMatching(breaks) } });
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

it("search needs both halves of its fix: the second shard alone is over budget", async () => {
  const s = loadScenario(SHIFTS[0].id);
  const g = s.referenceSolutions.find((r) => r.id === SHIFTS[0].best)!.graph;
  expect(await markFix(g, tune(g, "idx", { shards: 2 }), s.testCases, s.shift!, run, name)).toMatchObject({ ok: false, broke: "original", check: { label: expect.stringMatching(/^Costs under /) } });
});

// Hit rate and service time describe the work, so typing a better one is not a fix, and an added cache
// answers only the share the problem states.
describe("settings that describe the work are not a fix", () => {
  const typed = (what: string, id: string, best: string, box: string, params: Record<string, number>) => ({ what, id, best, fix: (g: DesignGraph) => tune(g, box, params) });
  // A cache at its default rate on the way into one box, read first and filled on a miss.
  const cacheBefore = (box: string) => (g: DesignGraph): DesignGraph => {
    const into = g.edges.filter((e) => e.to === box && (!e.ops || e.ops.some((o) => READS.includes(o))));
    return {
      ...g,
      nodes: [...g.nodes, { id: "extra", type: "cache", profile: "redis", params: {} }],
      edges: g.edges.flatMap((e) => (into.includes(e) ? [{ ...e, id: `x_${e.id}`, to: "extra", order: e.order + 1 }, { ...e, order: e.order + 2, missOf: `x_${e.id}` }] : [e])),
    };
  };
  const READS = ["suggest", "lookup", "simple"];
  const [search, assistant, profiles] = SHIFTS;
  const CASES = [
    typed("the edge's hit rate", search.id, search.best, "cdn", { hitRate: 0.99 }),
    typed("Redis's hit rate", search.id, search.best, "cache", { hitRate: 0.99 }),
    typed("the index's service time", search.id, search.best, "idx", { serviceMs: 2 }),
    typed("the cache's hit rate", profiles.id, profiles.best, "cache", { hitRate: 0.99 }),
    typed("the database's service time", profiles.id, profiles.best, "db", { serviceMs: 1 }),
    typed("the small model's service time", assistant.id, assistant.best, "small", { serviceMs: 500 }),
    { what: "an added answer cache", id: assistant.id, best: assistant.best, fix: cacheBefore("small") },
  ];
  it.each(CASES.flatMap((c) => ["", "@2", "@3"].map((v) => ({ ...c, v }))))("$id$v: $what", async ({ id, v, best, fix }) => {
    const s = loadScenario(id + v);
    const g = s.referenceSolutions.find((r) => r.id === best)!.graph;
    expect(await markFix(g, fix(g), s.testCases, s.shift!, run, name, s.work)).toMatchObject({ ok: false, broke: "shifted" });
  }, 60_000);
  it("would pass with the added cache at its default rate, so the stated rate is what stops it", async () => {
    const s = loadScenario(assistant.id);
    const g = s.referenceSolutions.find((r) => r.id === assistant.best)!.graph;
    expect(await markFix(g, cacheBefore("small")(g), s.testCases, s.shift!, run, name)).toMatchObject({ ok: true });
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
