import { describe, expect, it } from "vitest";
import { make, zipfKeys } from "./cache";
import { keysFor, lruHitRate, sizeFor } from "./che";

// Our own LRU, warm before it is scored.
function replayed(keyspace: number, skew: number, size: number): number {
  const N = 400_000;
  const keys = zipfKeys(keyspace, skew, N, 1);
  const lru = make("lru", size, keyspace);
  let hits = 0;
  for (let i = 0; i < N; i++) if (lru.access(keys[i]) && i >= N / 2) hits++;
  return hits / (N / 2);
}

describe("Che's approximation", () => {
  it.each([[100_000, 1, 10_000], [100_000, 1, 1_000], [100_000, 1.2, 10_000], [100_000, 0.8, 10_000], [20_000, 1, 2_000], [10_000, 0, 1_000]])("is within a point of the real LRU: %i keys, skew %d, %i held", (n, s, size) => {
    expect(Math.abs(lruHitRate({ keyspace: n, skew: s }, size) - replayed(n, s, size))).toBeLessThan(0.01);
  });

  it("picks keys that give the rate a problem states", () => {
    for (const rate of [0.05, 0.3, 0.6, 0.8, 0.9, 0.95, 0.98]) {
      const k = keysFor(rate);
      expect(Math.abs(replayed(k.keyspace, k.skew, k.size) - rate), `${rate}`).toBeLessThan(0.015);
    }
    expect(keysFor(0).size).toBe(0);
  });

  it("finds the size that gives a rate on known keys", () => {
    const keys = { keyspace: 20_000, skew: 1 };
    const size = sizeFor(keys, 0.9);
    expect(lruHitRate(keys, size)).toBeCloseTo(0.9, 2);
    expect(size).toBeGreaterThan(2_000);
  });
});
