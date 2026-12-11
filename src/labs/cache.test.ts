import { describe, expect, it } from "vitest";
import { replay, runCache, shiftStride, STRIP, trace, traceCache, zipfKeys, type CacheInput } from "./cache";

const base: CacheInput = { policy: "lru", capacity: 1_000, keyspace: 100_000, skew: 1, requests: 1_000_000, seed: 1 };

describe("cache lab", () => {
  // The table in the research note: 51%, 74% and 81% at 1%, 10% and 20% of keys.
  it.each([
    [1_000, 51],
    [10_000, 74],
    [20_000, 81],
  ])("exact LRU holding %i keys hits about %i%%", (capacity, percent) => {
    expect(Math.round(runCache({ ...base, capacity }).hitRate * 100)).toBe(percent);
  });

  it("is repeatable for a seed and differs for another", () => {
    const small = { ...base, requests: 20_000 };
    expect(runCache(small)).toEqual(runCache(small));
    expect(runCache({ ...small, seed: 2 }).hits).not.toBe(runCache(small).hits);
  });

  it("draws key 0 most often, and evenly at skew 0", () => {
    const count = (keys: Int32Array, k: number) => keys.filter((x) => x === k).length;
    const zipf = zipfKeys(100, 1, 100_000, 1);
    expect(count(zipf, 0)).toBeGreaterThan(count(zipf, 1));
    expect(count(zipfKeys(100, 0, 100_000, 1), 99)).toBeGreaterThan(850);
  });

  // Capacity 2. The reread of 1 saves it under LRU and LFU but not under FIFO.
  const stream = [1, 2, 1, 3, 1];
  it.each([
    ["lru", 2, 1],
    ["lfu", 2, 1],
    ["fifo", 1, 2],
  ] as const)("%s: %i hits, %i evictions", (policy, hits, evictions) => {
    expect(replay(policy, 2, 4, stream, 0)).toMatchObject({ hits, evictions });
  });

  it("LFU keeps the often-read key where LRU drops it", () => {
    const keys = [0, 0, 0, 1, 2, 0];
    expect(replay("lfu", 2, 3, keys, 0).hits).toBe(3);
    expect(replay("lru", 2, 3, keys, 0).hits).toBe(2);
  });

  it("matches a plain model of each policy on random traffic", () => {
    const keys = zipfKeys(60, 0.8, 5_000, 7);
    for (const policy of ["lru", "lfu", "fifo"] as const) {
      const held = new Map<number, { freq: number; used: number; added: number }>();
      let hits = 0;
      let evictions = 0;
      keys.forEach((k, t) => {
        const e = held.get(k);
        if (e) {
          hits++;
          e.freq++;
          e.used = t;
          return;
        }
        if (held.size === 8) {
          const rank = (v: { freq: number; used: number; added: number }) =>
            policy === "lru" ? v.used : policy === "fifo" ? v.added : v.freq * 1e6 + v.used;
          held.delete([...held].sort((a, b) => rank(a[1]) - rank(b[1]))[0][0]);
          evictions++;
        }
        held.set(k, { freq: 1, used: t, added: t });
      });
      expect(replay(policy, 8, 60, keys, 0)).toMatchObject({ hits, evictions });
    }
  });

  it("rejects inputs it cannot run", () => {
    expect(() => runCache({ ...base, capacity: 0 })).toThrow(RangeError);
    expect(() => runCache({ ...base, skew: -1 })).toThrow(RangeError);
  });
});

describe("cache lab traffic and trace", () => {
  const shifted: CacheInput = { policy: "lru", capacity: 10_000, keyspace: 100_000, skew: 1, requests: 200_000, seed: 1 };

  it("gives the same stream and trace for a seed", () => {
    expect(zipfKeys(1_000, 1, 5_000, 3, 1_000)).toEqual(zipfKeys(1_000, 1, 5_000, 3, 1_000));
    const a = traceCache({ ...shifted, shiftEvery: 50_000 }, 40);
    expect(traceCache({ ...shifted, shiftEvery: 50_000 }, 40)).toEqual(a);
    expect(a.windowHitRate).toHaveLength(40);
    expect(a.strips).toHaveLength(40 * STRIP);
    expect(a.evictionsSoFar.at(-1)).toBe(a.result.evictions);
  });

  it("moves the popular keys at each shift", () => {
    const keys = zipfKeys(1_000, 2, 2_000, 1, 1_000);
    const top = (xs: Int32Array) => {
      const n = new Map<number, number>();
      for (const k of xs) n.set(k, (n.get(k) ?? 0) + 1);
      return [...n].sort((x, y) => y[1] - x[1])[0][0];
    };
    expect(top(keys.subarray(0, 1_000))).toBe(0);
    expect(top(keys.subarray(1_000))).toBe(shiftStride(1_000));
  });

  // The spike's warning: on a still stream LFU wins every row, which would teach "always LFU".
  it("LFU wins when popularity holds still and loses when it shifts", () => {
    const rate = (policy: "lru" | "lfu", shiftEvery?: number) => traceCache({ ...shifted, policy, shiftEvery }, 0).result.hitRate;
    expect(rate("lfu")).toBeGreaterThan(rate("lru"));
    expect(rate("lfu", 50_000)).toBeLessThan(rate("lru", 50_000) - 0.05);
  });

  it("scores the same hits through trace and replay", () => {
    const keys = zipfKeys(500, 1, 10_000, 2);
    expect(trace("fifo", 50, 500, keys, 5_000, 25).result).toEqual(replay("fifo", 50, 500, keys, 5_000));
  });
});
