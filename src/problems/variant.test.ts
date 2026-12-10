import { describe, expect, it } from "vitest";
import { problem } from "./__fixtures__/problem";
import { paramValues, variant } from "./variant";

describe("variant", () => {
  it("is the problem as written at the defaults", () => {
    const v = variant(problem);
    expect(v.values).toEqual({ rps: 100, burst: 3, dbMs: 5 });
    expect(v.testCases.map((t) => t.load)).toEqual(problem.testCases.map((t) => t.load));
    expect(v.start?.nodes.find((n) => n.type === "database")?.params.serviceMs).toBe(5);
  });

  it("sets rps on every case, the burst where there is one, and node params on the start design", () => {
    const v = variant(problem, { rps: 150, burst: 4, dbMs: 2 });
    expect(v.testCases.map((t) => t.load.rps)).toEqual([150, 150]);
    expect(v.testCases[0].load.burst).toBeUndefined();
    expect(v.testCases[1].load.burst?.multiplier).toBe(4);
    expect(v.start?.nodes.find((n) => n.type === "database")?.params.serviceMs).toBe(2);
    expect(problem.testCases[0].load.rps).toBe(100);
  });

  it("rejects a value outside the range", () => {
    expect(() => paramValues(problem, { rps: 500 })).toThrow(/outside/);
  });
});
