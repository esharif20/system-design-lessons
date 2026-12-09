import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyse, simulate } from "@/src/sim";
import * as m from "./model";

const data = JSON.parse(readFileSync("content/ddia-1e/ch01/diagrams.json", "utf8"));

describe("diagram numbers equal the simulator's", () => {
  it("load parameters: utilisation and p99 are analyse() output for the same inputs", () => {
    const tc = { id: "load", label: "load", seed: 1, failures: [], invariants: [], load: { rps: 6000, durationS: 20, warmupS: 2, operations: [{ name: "read", share: 0.97, kind: "read" as const }, { name: "post", share: 0.03, kind: "write" as const }] } };
    const r = analyse(m.LOAD_GRAPH, tc);
    const n = m.loadNumbers(6000, 0.97);
    expect(n.util.db).toBe(r.nodes.find((x) => x.id === "db")!.utilisation);
    expect(n.p99Ms).toBe(Math.max(...Object.values(r.ops).map((o) => o.p99Ms)));
    expect(n.readsPerSecond).toBeCloseTo(5820);
    expect(n.postsPerSecond).toBeCloseTo(180);
  });

  it("load parameters: the top of the slider saturates the database", () => {
    expect(m.loadNumbers(m.LOAD_RANGE.rps.min, 0.97).saturated).toBe(false);
    expect(m.loadNumbers(m.LOAD_RANGE.rps.max, 0.97).saturated).toBe(true);
  });

  it("fan-out: engine cache writes equal the book's example in diagrams.json", () => {
    const f = data["load-parameters"].fanout;
    expect(m.cacheWritesPerSecond({ readsPerSecond: 5820, postsPerSecond: f.postsPerSecond, averageFollowers: f.averageFollowers })).toBe(f.cacheWritesPerSecond);
  });

  it("fan-out: read-on-demand overloads the store, write-time does not, a celebrity hurts only write-time", () => {
    const f = { readsPerSecond: 5820, postsPerSecond: 174, averageFollowers: 75, celebrityAudience: 1 };
    expect(m.fanoutNumbers("read", f).overloaded).toBe(true);
    expect(m.fanoutNumbers("write", f).overloaded).toBe(false);
    const big = { ...f, celebrityAudience: data["load-parameters"].fanout.largestAudience };
    expect(m.fanoutNumbers("write", big).opsPerSecond).toBeGreaterThan(m.fanoutNumbers("write", f).opsPerSecond * 1.5);
    expect(m.fanoutNumbers("hybrid", big).opsPerSecond).toBe(m.fanoutNumbers("hybrid", f).opsPerSecond);
  });

  it("percentiles: markers are simulate() output and a slow call drags the tail more than the mean", () => {
    const base = m.percentilesRun(false);
    const slow = m.percentilesRun(true);
    expect(m.markersOf(base).p99Ms).toBe(base.ops.read.p99Ms);
    expect(m.markersOf(slow).p99Ms).toBeGreaterThan(m.markersOf(base).p99Ms * 1.3);
    expect(m.markersOf(slow).p50Ms).toBeLessThan(m.markersOf(base).p50Ms * 1.3);
    expect(m.percentilesRun(true)).toEqual(slow); // seeded
    expect(simulate(m.PCT_GRAPH, { id: "pct", label: "pct", seed: 1, failures: [], invariants: [], load: { rps: 60, durationS: 20, warmupS: 2, operations: [{ name: "read", share: 1, kind: "read" }] } }, { seed: 1 }).ops.read.p99Ms).toBe(base.ops.read.p99Ms);
  });

  it("percentiles: the book's recorded response times give the p50, p95, p99 in diagrams.json", () => {
    const p = data.percentiles;
    expect(m.percentile(p.responseTimesMs, 50)).toBe(p.p50);
    expect(m.percentile(p.responseTimesMs, 95)).toBe(p.p95);
    expect(m.percentile(p.responseTimesMs, 99)).toBe(p.p99);
  });

  it("histogram replay fills left to right and ends at the final counts", () => {
    const h = { binEdgesMs: [0, 1, 2, 3], counts: [4, 6, 2] };
    expect(m.revealed(h, 0)).toEqual([0, 0, 0]);
    expect(m.revealed(h, 0.5)).toEqual([4, 2, 0]);
    expect(m.revealed(h, 1)).toEqual([4, 6, 2]);
  });

  it("tail amplification matches diagrams.json", () => {
    const t = data.fanout;
    t.calls.forEach((n: number, i: number) => expect(m.chanceAtLeastOneSlow(t.slowShare, n)).toBeCloseTo(t.chanceAtLeastOneSlow[i], 4));
  });
});

describe("growth", () => {
  it("both ways of scaling take the database below saturation", () => {
    expect(m.growthNumbers("none").util).toBeGreaterThan(1);
    expect(m.growthNumbers("up").util).toBeLessThan(1);
    expect(m.growthNumbers("out").util).toBeLessThan(1);
  });
});
