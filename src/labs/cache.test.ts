import { describe, expect, it } from "vitest";
import { replay, runCache, zipfKeys, type CacheInput } from "./cache";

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
