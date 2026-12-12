// GH-93: interview slices load at each level and seed, keep hidden facts hidden, and are solvable:
// the reference passes and the tempting design fails on every seed at every level.
import { describe, expect, it, vi } from "vitest";
import { LEVELS, ScenarioPublic, type DesignGraph, type TestCase } from "@/src/contracts";
import { simulate } from "@/src/sim/des";
import { VARIANTS } from "@/src/scenario/variants";
import { variantCount, variantId } from "@/src/scenario/variants/core";
import { loadScenario } from "./index";
import { listSlices, parseSliceId, sliceId } from "./slices";
import { applyPatch } from "@/src/slices/patch";
import { editableFields } from "@/src/scenario/board";

vi.mock("server-only", () => ({}));
const { loadHidden } = await import("./hidden");

const passes = (graph: DesignGraph, cases: TestCase[]) => cases.every((tc) => simulate(graph, tc, { maxRequests: 5000 }).invariants.every((i) => i.pass));
const slices = listSlices();

describe("slice ids", () => {
  it("parse into product, slice, level and seed", () => {
    expect(parseSliceId("slice.video-streaming.play-position.staff@4")).toEqual({ product: "video-streaming", slice: "play-position", level: "staff", seed: 4 });
    expect(() => parseSliceId("slice.video-streaming.play-position")).toThrow();
    expect(() => parseSliceId("slice.video-streaming.play-position.principal")).toThrow();
    expect(() => loadScenario("slice.video-streaming.nope.mid")).toThrow();
  });
});

describe("the contract", () => {
  it("rejects a slice without its slice fields, and a chapter scenario without a chapter", () => {
    const s = loadScenario(sliceId("video-streaming", "play-position", "mid"));
    expect(ScenarioPublic.safeParse({ ...s, levels: undefined }).success).toBe(false);
    expect(ScenarioPublic.safeParse({ ...s, chapter: 3 }).success).toBe(false);
    expect(ScenarioPublic.safeParse({ ...loadScenario("ddia-1e.1.home-timeline"), chapter: undefined }).success).toBe(false);
  });
});

describe.each(slices.map((s) => [s.id, s] as const))("%s", (base, authored) => {
  const { product, slice } = parseSliceId(`${base}.mid`);
  const rank = <T extends { rank: number }>(r: T[]) => [...r].sort((a, b) => a.rank - b.rank);
  const worst = rank(authored.referenceSolutions)[0];
  const best = rank(authored.referenceSolutions).at(-1)!;

  it("has no chapter, cites nothing it cannot back, and links its sources", () => {
    expect(authored.chapter).toBeUndefined();
    for (const r of authored.referenceSolutions) expect(r.refs.length > 0 || r.ours).toBe(true);
    for (const src of authored.sources) expect(src.url).toMatch(/^https:\/\//);
  });

  it.each(LEVELS)("at %s, filters facts and follow-ups to the level", (level) => {
    const id = sliceId(product, slice, level);
    const pub = loadScenario(id);
    const hidden = loadHidden(id);
    expect(pub.id).toBe(id);
    expect(pub.level).toBe(level);
    const rungs = pub.levels![level].rungs;
    for (const f of hidden.followUps) expect(!f.rung || rungs.includes(f.rung)).toBe(true);
    for (const f of hidden.facts) expect(!f.levels || f.levels.includes(level)).toBe(true);
    const cap = pub.levels![level].costCapUsd;
    for (const tc of pub.testCases) expect(tc.invariants.some((i) => i.kind === "monthly_cost_below")).toBe(cap !== undefined);
    // The opener says the slice and its headline scale, never a fact that matters.
    for (const f of hidden.facts.filter((x) => x.matters)) expect(pub.briefMd).not.toContain(f.answer);
  });

  it("names a flip fact that exists for every pair", () => {
    const facts = new Set(loadHidden(sliceId(product, slice, "mid")).facts.map((f) => f.id));
    for (const p of authored.pairs) expect(facts.has(p.flipFact)).toBe(true);
  });

  const count = variantCount(VARIANTS[`${base}.mid`]);
  it("has at least three seeded variants", () => expect(count).toBeGreaterThanOrEqual(3));

  it("uses only settings a learner can pick on the board, at every size", () => {
    const beyond = Array.from({ length: count }, (_, i) => loadScenario(variantId(sliceId(product, slice, "mid"), i + 1))).flatMap((s) =>
      s.referenceSolutions.flatMap((r) =>
        r.graph.nodes.flatMap((n) =>
          editableFields(n).flatMap((f) => {
            const v = n.params[f.key as keyof typeof n.params];
            return v !== undefined && (v < f.min || v > f.max) ? [`${s.id} ${r.id}: ${n.label} ${f.label} ${v}, board ${f.min} to ${f.max}`] : [];
          }),
        ),
      ),
    );
    expect(beyond).toEqual([]);
  });

  const runs = LEVELS.flatMap((level) => Array.from({ length: count }, (_, i) => [level, i + 1] as const));
  it.each(runs)("at %s, seed %i: the reference passes and the tempting design fails", (level, seed) => {
    const pub = loadScenario(variantId(sliceId(product, slice, level), seed));
    const ref = (id: string) => pub.referenceSolutions.find((r) => r.id === id)!.graph;
    expect(passes(ref(best.id), pub.testCases), `${best.title} should pass`).toBe(true);
    expect(passes(ref(worst.id), pub.testCases), `${worst.title} should fail`).toBe(false);
  }, 60_000);
});

describe("video streaming, play position", () => {
  it("B is honest: saving on pause only lets the one-database design pass the peak", () => {
    const pub = loadScenario(sliceId("video-streaming", "play-position", "senior"));
    const pair = pub.pairs.find((p) => p.id === "save-interval")!;
    const one = pub.referenceSolutions.find((r) => r.id === "one-database")!.graph;
    const peak = pub.testCases.filter((t) => t.id === "evening-peak");
    const b = applyPatch(one, pair.patch, peak);
    if (!b.ok) throw new Error(b.why);
    expect(passes(one, peak)).toBe(false);
    expect(passes(b.graph, b.cases)).toBe(true);
  });
});

describe("the 21:00 ramp", () => {
  it("climbs to the peak, and scales with the variant", () => {
    const at = (seed: number) => loadScenario(variantId(sliceId("video-streaming", "play-position", "mid"), seed)).testCases.find((t) => t.id === "nine-pm")!;
    const base = at(1);
    const save = (tc: typeof base) => tc.schedule!.filter((g) => g.op === "save_position");
    const rate = (tc: typeof base) => tc.load.rps * tc.load.operations.find((o) => o.name === "save_position")!.share;
    expect(save(base).at(-1)!.rps).toBeCloseTo(rate(base), 0);
    const r = simulate(loadScenario(sliceId("video-streaming", "play-position", "mid")).referenceSolutions.find((x) => x.id === "cache-and-log")!.graph, base, { maxRequests: 5000 });
    expect(r.series).toBeDefined();
    const busy = at(9); // 30 million, every 6 seconds
    expect(save(busy).at(-1)!.rps).toBeCloseTo(rate(busy), 0);
    expect(busy.schedule!.find((g) => g.op === "resume")!.rps).toBe(600);
  });
});

describe("ticketing, event page under a rush", () => {
  const seeds = Array.from({ length: variantCount(VARIANTS["slice.ticketing.event-page.mid"]) }, (_, i) => i + 1);
  const at = (seed: number) => loadScenario(variantId(sliceId("ticketing", "event-page", "senior"), seed));
  const graph = (s: ReturnType<typeof at>, id: string) => s.referenceSolutions.find((r) => r.id === id)!.graph;

  it.each(seeds)("seed %i: a CDN and cache without a waiting room still fails", (seed) => {
    const s = at(seed);
    expect(passes(graph(s, "cached"), s.testCases)).toBe(false);
  }, 60_000);

  it("a waiting room that shuts the door does not pass", () => {
    const s = at(1);
    const shut = structuredClone(graph(s, "full-design"));
    shut.nodes.find((n) => n.type === "rate_limiter")!.params = { rps: 1 };
    expect(passes(shut, s.testCases)).toBe(false);
  }, 60_000);

  it("every seed's operation shares add up and its numbers reach the learner's text", () => {
    for (const seed of seeds) {
      const s = at(seed);
      for (const tc of s.testCases) expect(tc.load.operations.reduce((t, o) => t + o.share, 0)).toBeCloseTo(1, 6);
      expect(s.simScale!.noteMd).toContain(`${s.testCases[0].load.rps.toLocaleString("en-GB")} requests`);
      expect(() => loadHidden(variantId(sliceId("ticketing", "event-page", "staff"), seed))).not.toThrow();
    }
  });
});

describe("ride requests at a stadium", () => {
  const seeds = Array.from({ length: variantCount(VARIANTS["slice.ride-hailing.stadium-requests.mid"]) }, (_, i) => i + 1);
  const at = (seed: number) => loadScenario(variantId(sliceId("ride-hailing", "stadium-requests", "senior"), seed));
  const graph = (s: ReturnType<typeof at>, id: string) => s.referenceSolutions.find((r) => r.id === id)!.graph;

  it("has at most nine seeds", () => expect(seeds.length).toBeLessThanOrEqual(9));

  it.each(seeds)("seed %i: dropping the crowd fails on errors alone", (seed) => {
    const s = at(seed);
    for (const tc of s.testCases) {
      const failed = simulate(graph(s, "shed"), tc, { maxRequests: 5000 }).invariants.filter((i) => !i.pass).map((i) => i.id);
      expect(failed).toContain("errors");
    }
  }, 60_000);

  // Sharding the claim store lets a design with no queue keep up with the surge, so a store that slows
  // has to be what fails it: only a queue turns that into waiting.
  it.each(seeds)("seed %i: matching while the rider waits fails, sharded or not", (seed) => {
    const s = at(seed);
    for (const shards of [1, 2, 4, 8]) {
      const g = structuredClone(graph(s, "synchronous"));
      g.nodes.find((n) => n.type === "database")!.params = { shards };
      expect(passes(g, s.testCases), `${shards} shards`).toBe(false);
    }
  }, 60_000);

  it("a queue turns the surge into a wait, and one consumer makes it far longer", () => {
    const s = at(1);
    const tc = s.testCases[0];
    const lag = (g: DesignGraph) => simulate(g, tc, { maxRequests: 50_000 }).queueLagMs!.p99Ms;
    const slow = structuredClone(graph(s, "full-design"));
    slow.nodes.find((n) => n.type === "queue")!.params = { partitions: 48, consumers: 1 };
    expect(lag(graph(s, "full-design"))).toBeLessThan(60_000);
    expect(lag(slow)).toBeGreaterThan(2 * lag(graph(s, "full-design")));
  }, 60_000);

  it("every seed's numbers reach the learner's text and the hidden file loads", () => {
    for (const seed of seeds) {
      const s = at(seed);
      expect(s.simScale!.noteMd).toContain(`${s.testCases[0].load.rps.toLocaleString("en-GB")} requests`);
      expect(() => loadHidden(variantId(sliceId("ride-hailing", "stadium-requests", "staff"), seed))).not.toThrow();
    }
  });
});

describe("slice order", () => {
  it("lists real systems in ladder order, URL shortener first", async () => {
    const { listSlices, SLICE_LADDER } = await import("./slices");
    const products = [...new Set(listSlices().map((s) => s.product!.id))];
    expect(products[0]).toBe("url-shortener");
    const known = products.filter((p) => SLICE_LADDER.includes(p));
    expect(known).toEqual(SLICE_LADDER.filter((p) => known.includes(p)));
  });
});
