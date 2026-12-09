import { describe, expect, it } from "vitest";
import { erlangB, erlangC, mmcResponseQuantile, station } from "./queueing";

describe("queueing closed forms", () => {
  it("matches Erlang B and C", () => {
    expect(erlangB(1, 1)).toBeCloseTo(0.5, 12);
    expect(erlangC(2, 1)).toBeCloseTo(1 / 3, 12);
    expect(erlangC(1, 0.8)).toBeCloseTo(0.8, 12); // M/M/1: P(wait) = rho
    expect(erlangC(4, 3.2)).toBeCloseTo(0.596432, 5);
  });
  it("gives M/M/1 and M/M/c waits", () => {
    const s1 = station({ lambdaPerS: 80, meanMs: 10, cs2: 1, servers: 1, windowS: [0, 1] });
    expect(s1.rho).toBeCloseTo(0.8, 12);
    expect(s1.meanWaitMs + 10).toBeCloseTo(50, 9);
    const s4 = station({ lambdaPerS: 80, meanMs: 40, cs2: 1, servers: 4, windowS: [0, 1] });
    expect(s4.meanWaitMs).toBeCloseTo((erlangC(4, 3.2) / 20) * 1000, 9);
    expect(mmcResponseQuantile(80, 10, 1, 0.99)).toBeCloseTo(50 * Math.log(100), 6);
  });
  it("halves the wait for deterministic service (Allen-Cunneen, exact for M/D/1)", () => {
    const s = station({ lambdaPerS: 80, meanMs: 10, cs2: 0, servers: 1, windowS: [0, 1] });
    expect(s.meanWaitMs).toBeCloseTo(20, 9);
  });
  it("saturates: fluid growth without a bound, rejections with one", () => {
    const s = station({ lambdaPerS: 200, meanMs: 10, cs2: 1, servers: 1, windowS: [10, 110] });
    expect(s.saturated).toBe(true);
    expect(s.wait).toEqual({ kind: "uniform", fromMs: 10_000, toMs: 110_000 });
    const b = station({ lambdaPerS: 200, meanMs: 10, cs2: 1, servers: 1, maxQueue: 5, windowS: [0, 1] });
    expect(b.blockProb).toBeCloseTo(0.5, 9);
    expect(b.meanWaitMs).toBe(50);
  });
});
