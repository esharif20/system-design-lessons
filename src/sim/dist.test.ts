import { describe, expect, it } from "vitest";
import * as D from "./dist";

const grid: D.Grid = { dt: 0.25, n: 4096 };

describe("lattice distributions", () => {
  it("keeps exponential percentiles and mean", () => {
    const d = D.exponentialDist(grid, 50);
    expect(D.total(d)).toBeCloseTo(1, 9);
    expect(D.mean(grid, d)).toBeCloseTo(50, 1);
    expect(D.quantile(grid, d, 0.99)).toBeCloseTo(50 * Math.log(100), 2);
  });
  it("convolves (series) and takes maxima (parallel)", () => {
    const e = D.exponentialDist(grid, 10);
    expect(D.mean(grid, D.convolve(grid, e, e))).toBeCloseTo(20, 1);
    // E[max of two exp(10)] = 15; CDF^2 matches maxOf of two copies.
    expect(D.mean(grid, D.maxOf([e, e]))).toBeCloseTo(15, 1);
    expect(D.mean(grid, D.maxOfCopies(e, 2))).toBeCloseTo(15, 1);
    expect(D.mean(grid, D.shift(grid, e, 5))).toBeCloseTo(15, 1);
  });
  it("mixes, rebins and builds waits", () => {
    const m = D.mix([[0.5, D.delta(grid, 0)], [0.5, D.delta(grid, 10)]]);
    expect(D.mean(grid, m)).toBeCloseTo(5, 6);
    expect(D.mean({ dt: 1, n: 100 }, D.rebin(grid, m, { dt: 1, n: 100 }))).toBeCloseTo(5, 6);
    expect(D.mean(grid, D.waitDist(grid, 0.4, 20))).toBeCloseTo(8, 1);
    expect(D.mean(grid, D.uniformDist(grid, 10, 30))).toBeCloseTo(20, 1);
    expect(D.mean(grid, D.lognormalDist(grid, 100, 0.3))).toBeCloseTo(100, 0);
  });
  it("computes erf", () => {
    expect(D.erf(0)).toBeCloseTo(0, 6);
    expect(D.erf(1)).toBeCloseTo(0.8427007929, 6);
    expect(D.erf(-1)).toBeCloseTo(-0.8427007929, 6);
  });
});
