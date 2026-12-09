import { describe, expect, it } from "vitest";
import { exponential, hash32, lognormal, mulberry32, stream, triangular } from "./rng";

const meanOf = (f: () => number, n = 200_000) => {
  let s = 0;
  for (let i = 0; i < n; i++) s += f();
  return s / n;
};

describe("rng", () => {
  it("is deterministic per seed and differs across seeds", () => {
    const a = mulberry32(42), b = mulberry32(42), c = mulberry32(43);
    const xa = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(xa);
    expect([c(), c(), c()]).not.toEqual(xa);
  });
  it("gives independent streams per key", () => {
    expect(stream(1, "svc:app")()).not.toBe(stream(1, "svc:db")());
    expect(stream(1, "svc:app")()).toBe(stream(1, "svc:app")());
    expect(hash32("a")).not.toBe(hash32("b"));
  });
  it("draws uniform, exponential and lognormal with the right means", () => {
    const r = mulberry32(7);
    expect(meanOf(r)).toBeCloseTo(0.5, 2);
    expect(meanOf(() => exponential(r, 10)) / 10).toBeCloseTo(1, 1);
    expect(meanOf(() => lognormal(r, 10, 0.3)) / 10).toBeCloseTo(1, 1);
  });
  it("keeps triangular draws in range", () => {
    const r = mulberry32(9);
    for (let i = 0; i < 1000; i++) {
      const x = triangular(r, 1, 2, 5);
      expect(x).toBeGreaterThanOrEqual(1);
      expect(x).toBeLessThanOrEqual(5);
    }
    expect(triangular(r, 3, 3, 3)).toBe(3);
  });
});
