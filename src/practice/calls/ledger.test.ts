import { describe, expect, it } from "vitest";
import { biasLine, calibration, CALLS_KEY, MAX_CALLS, readCalls, recordCalls, scoreCall, type Call } from "./ledger";

const call = (over: Partial<Call> = {}): Call => ({ id: "c", kind: "breaking_point", problemId: "slice.p.s", variant: 1, seed: 1, predicted: 2, actual: 2, score: 1, at: "2026-12-11T10:00:00.000Z", ...over });
const memory = (init?: string) => {
  const m = new Map<string, string>(init === undefined ? [] : [[CALLS_KEY, init]]);
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("scoreCall", () => {
  it("scores a breaking point by how many doublings it is off, either way", () => {
    expect(scoreCall("breaking_point", 4, 4)).toBe(1);
    expect(scoreCall("breaking_point", 4 * Math.SQRT2, 4)).toBeCloseTo(0.5);
    expect(scoreCall("breaking_point", 4 / Math.SQRT2, 4)).toBeCloseTo(0.5);
    expect(scoreCall("breaking_point", 7.9, 4)).toBeGreaterThan(0);
    expect(scoreCall("breaking_point", 8, 4)).toBe(0);
    expect(scoreCall("breaking_point", 1, 20)).toBe(0);
    expect(scoreCall("breaking_point", 0, 4)).toBe(0);
    expect(scoreCall("breaking_point", "soon", 4)).toBe(0);
  });
  it("scores the first to fail as right or wrong", () => {
    expect(scoreCall("first_to_fail", "db", "db")).toBe(1);
    expect(scoreCall("first_to_fail", "app", "db")).toBe(0);
  });
  it("scores a fix as the reference's changes over the learner's, capped at 1", () => {
    expect(scoreCall("smallest_fix", 2, 2)).toBe(1);
    expect(scoreCall("smallest_fix", 4, 1)).toBe(0.25);
    expect(scoreCall("smallest_fix", 1, 2)).toBe(1);
    expect(scoreCall("smallest_fix", 0, 1)).toBe(1);
  });
});

describe("calibration", () => {
  it("averages every score, and the bias over breaking points only", () => {
    expect(calibration([])).toEqual({ n: 0, meanScore: 0, bias: null });
    expect(calibration([call({ kind: "first_to_fail", predicted: "a", actual: "b", score: 0 })])).toEqual({ n: 1, meanScore: 0, bias: null });
    const c = calibration([call({ predicted: 4, actual: 2, score: 0 }), call({ predicted: 2, actual: 2, score: 1 }), call({ kind: "smallest_fix", predicted: 9, actual: 1, score: 0.5 })]);
    expect(c).toEqual({ n: 3, meanScore: 0.5, bias: 0.5 });
  });
  it("says the bias in words", () => {
    expect(biasLine(null)).toBeNull();
    expect(biasLine(Math.log2(1.4))).toBe("You overestimate capacity by about 40%");
    expect(biasLine(Math.log2(0.7))).toBe("You underestimate capacity by about 30%");
    expect(biasLine(0.01)).toBe("Your capacity calls are close to the mark");
  });
});

describe("storage", () => {
  it("keeps calls in order and drops the oldest past the cap", () => {
    const s = memory();
    recordCalls(s, Array.from({ length: MAX_CALLS }, (_, i) => call({ id: `c${i}` })));
    const next = recordCalls(s, [call({ id: "new1" }), call({ id: "new2" })]);
    expect(next).toHaveLength(MAX_CALLS);
    expect(next[0].id).toBe("c2");
    expect(next.at(-1)!.id).toBe("new2");
    expect(readCalls(s)).toEqual(next);
  });
  it("reads corrupt storage as empty, and keeps the good entries beside a bad one", () => {
    for (const bad of ["{not json", "null", "{}", "3"]) expect(readCalls(memory(bad))).toEqual([]);
    expect(readCalls(memory(JSON.stringify([call(), null, { id: "x" }, call({ score: 7 }), call({ id: "ok" })]))).map((c) => c.id)).toEqual(["c", "ok"]);
    expect(recordCalls(memory("{not json"), [call()])).toHaveLength(1);
  });
  it("survives a store that refuses to read or write", () => {
    const s = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); } };
    expect(recordCalls(s, [call()])).toHaveLength(1);
  });
});
