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
    expect(m.cacheWritesPerSecond({ readsPerSecond: 300000, postsPerSecond: f.postsPerSecond, averageFollowers: f.averageFollowers })).toBe(f.cacheWritesPerSecond);
  });

  it("fan-out: read-on-demand overloads the store, write-time does not, a celebrity hurts only write-time", () => {
    const f = { readsPerSecond: 300000, postsPerSecond: 4600, averageFollowers: 75, celebrityAudience: 1 };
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

describe("fan-out scene", () => {
  const fd = data["load-parameters"].fanout;
  const input = (celebrityAudience: number) => ({ readsPerSecond: 300000, postsPerSecond: fd.postsPerSecond, averageFollowers: fd.averageFollowers, celebrityAudience });
  const run = (design: m.FanoutDesign, f: m.FanoutInput) => {
    const total = f.readsPerSecond + f.postsPerSecond + m.CELEBRITY_POSTS_PER_SECOND;
    return analyse(m.fanoutGraph(design, f), { id: "fanout", label: "fanout", seed: 1, failures: [], invariants: [], load: { rps: total, durationS: 20, warmupS: 2, operations: [
      { name: "read", share: f.readsPerSecond / total, kind: "read" as const },
      { name: "post", share: f.postsPerSecond / total, kind: "write" as const },
      { name: "celebrity post", share: m.CELEBRITY_POSTS_PER_SECOND / total, kind: "write" as const },
    ] } });
  };

  it("posts per second has one value in diagrams.json", () => {
    expect(data["load-parameters"].operations[1].perSecond).toBe(fd.postsPerSecond);
  });

  it("per-node numbers and the read p99 are analyse() output", () => {
    for (const design of ["read", "write", "hybrid"] as const) {
      const f = input(1);
      const r = run(design, f);
      const s = m.fanoutScene(design, f);
      for (const n of r.nodes) expect(s.nodes[n.id]).toEqual({ util: n.utilisation, rps: n.throughputRps });
      expect(s.readP99Ms).toBe(r.ops.read.p99Ms);
      expect(m.fanoutNumbers(design, f)).toEqual({ design, opsPerSecond: s.opsPerSecond, util: s.util, overloaded: s.overloaded });
    }
  });

  it("at the book's Twitter load, fan-out on read is about 44 times over; on write the cache is half busy", () => {
    const read = m.fanoutScene("read", input(1));
    expect(read.nodes.db.util).toBeCloseTo(43.95, 1);
    expect(Math.round(read.opsPerSecond)).toBe(22504605); // 300k reads x 75 lookups, plus posts
    const write = m.fanoutScene("write", input(1));
    expect(write.nodes.cache.util).toBeCloseTo(0.504, 2);
    expect(Math.round(write.opsPerSecond)).toBe(645005); // 300k reads + 345k timeline writes
    expect(write.nodes.db.rps).toBeCloseTo(4605, 0); // the post store keeps every post (Figure 1-3)
    expect(write.nodes.db.util).toBeLessThan(0.05);
    const hybrid = m.fanoutScene("hybrid", input(1));
    expect(hybrid.overloaded).toBe(false);
  });

  it("one celebrity turns write fan-out red only past about 128,000 followers; hybrid stays flat", () => {
    expect(fd.largestAudience).toBe(30_000_000); // "over 30 million followers" (DDIA 1e, ch. 1, Describing Load)
    expect(m.fanoutScene("write", input(120_000)).overloaded).toBe(false);
    expect(m.fanoutScene("write", input(130_000)).overloaded).toBe(true);
    expect(m.fanoutScene("write", input(fd.largestAudience)).overloaded).toBe(true);
    expect(m.fanoutScene("hybrid", input(fd.largestAudience)).util).toBe(m.fanoutScene("hybrid", input(1)).util);
  });

  it("lookups per read: one per followed account when merging at read, one otherwise", () => {
    expect(m.lookupsPerRead("read", fd)).toBe(75);
    expect(m.lookupsPerRead("write", fd)).toBe(1);
    expect(m.lookupsPerRead("hybrid", fd)).toBe(1);
  });
});
