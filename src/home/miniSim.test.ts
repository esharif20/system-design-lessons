import { describe, expect, it } from "vitest";
import { analyse } from "@/src/sim";
import { MINI_GRAPH, RPS_RANGE, buildReplay, dotLifeMs, dotPosition, liveStats, miniCase, sampleLatencies } from "./miniSim";

describe("hero mini simulation", () => {
  it("the load slider changes p99 through analyse() within 50 ms", () => {
    // Warm up, then take the fastest of 5 runs: it measures the code, not a busy machine.
    for (let i = 0; i < 3; i++) liveStats(RPS_RANGE.start);
    let best = Infinity;
    for (let i = 0; i < 5; i++) {
      const t = performance.now();
      liveStats(i % 2 ? 60 : 200);
      best = Math.min(best, performance.now() - t);
    }
    expect(best).toBeLessThan(50);
    expect(liveStats(200).p99Ms).toBeGreaterThan(liveStats(60).p99Ms * 10);
  });

  it("shows the same numbers as the engine for the same input", () => {
    const r = analyse(MINI_GRAPH, miniCase(120));
    expect(liveStats(120).p99Ms).toBe(r.ops.read.p99Ms);
  });

  it("tips the database over utilisation 1 at the top of the slider", () => {
    expect(liveStats(RPS_RANGE.start).saturated).toBe(false);
    const top = liveStats(RPS_RANGE.max);
    expect(top.saturated).toBe(true);
    expect(top.util.db).toBeGreaterThan(1);
  });

  it("replays a finished run: sampled latencies lie inside the histogram and are seeded", () => {
    const a = buildReplay(100, 3, 200);
    const b = buildReplay(100, 3, 200);
    expect(a.latenciesMs).toEqual(b.latenciesMs);
    expect(a.latenciesMs).toHaveLength(200);
    const hist = { binEdgesMs: [0, 10, 20], counts: [0, 5] };
    for (const x of sampleLatencies(hist, 50, 1)) expect(x).toBeGreaterThanOrEqual(10);
  });

  it("a saturated replay has a far heavier tail than a quiet one", () => {
    const q = buildReplay(60, 1, 300).latenciesMs;
    const s = buildReplay(220, 1, 300).latenciesMs;
    const med = (xs: number[]) => [...xs].sort((x, y) => x - y)[xs.length >> 1];
    expect(med(s)).toBeGreaterThan(med(q) * 5);
  });

  it("dots wait before the database and finish at it", () => {
    const life = dotLifeMs(2000);
    expect(dotPosition(life, 0)).toBe(0);
    expect(dotPosition(life, life / 2)).toBeCloseTo(2.7);
    expect(dotPosition(life, life)).toBe(3);
    expect(dotLifeMs(1)).toBe(600);
    expect(dotLifeMs(1e6)).toBe(6000);
  });
});
