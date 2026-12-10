import { describe, expect, it } from "vitest";
import type { Invariant, SimResult, TestCase } from "@/src/contracts";
import { problem, result, start } from "./__fixtures__/problem";
import { checkClaim, claimVerdict, invariantVerdict } from "./claims";
import type { Sim } from "./feedback";

const p99: Invariant = { id: "p99", kind: "p99_below", ms: 100 };
const tput: Invariant = { id: "t", kind: "throughput_at_least", rps: 100 };
const res = (actual: number, pass: boolean) => ({ id: "x", pass, actual, threshold: 100, label: "" });

describe("invariantVerdict", () => {
  it("needs 20% clearance either side of the threshold", () => {
    expect(invariantVerdict(p99, res(80, true))).toBe("pass");
    expect(invariantVerdict(p99, res(90, true))).toBe("close");
    expect(invariantVerdict(p99, res(110, false))).toBe("close");
    expect(invariantVerdict(p99, res(120, false))).toBe("fail");
    expect(invariantVerdict(tput, res(120, true))).toBe("pass");
    expect(invariantVerdict(tput, res(80, false))).toBe("fail");
  });
});

describe("claimVerdict", () => {
  const tc = problem.testCases[0];
  it("holds a fails claim only for exactly the failed set, and says close near a threshold", () => {
    expect(claimVerdict(start, tc, result({ p99: 300 }), { kind: "fails", invariants: ["p99"] })).toBe("holds");
    expect(claimVerdict(start, tc, result({ p99: 30 }), { kind: "fails", invariants: ["p99"] })).toBe("fails");
    expect(claimVerdict(start, tc, result({ p99: 30 }), { kind: "fails", invariants: [] })).toBe("holds");
    expect(claimVerdict(start, tc, result({ p99: 95 }), { kind: "fails", invariants: [] })).toBe("close");
  });

  it("checks the bottleneck's type and a p99 floor", () => {
    expect(claimVerdict(start, tc, result({ util: { a: 0.2, d: 0.9 } }), { kind: "bottleneck", nodeType: "database" })).toBe("holds");
    expect(claimVerdict(start, tc, result({ util: { a: 0.9, d: 0.2 } }), { kind: "bottleneck", nodeType: "database" })).toBe("fails");
    expect(claimVerdict(start, tc, result({ p99: 130 }), { kind: "p99_above", ms: 100 })).toBe("holds");
    expect(claimVerdict(start, tc, result({ p99: 100 }), { kind: "p99_above", op: "read", ms: 100 })).toBe("close");
  });
});

describe("checkClaim", () => {
  it("runs the named test case, after the named probe", () => {
    const seen: TestCase[] = [];
    const sim: Sim = { simulate: (_g, tc) => (seen.push(tc), result({ testCaseId: tc.id, p99: 300 }) as SimResult) };
    const probes = [{ id: "burst", label: "B", lessonMd: "B.", failures: [], patch: [], burst: { atS: 1, durationS: 1, multiplier: 2 } }];
    expect(checkClaim(sim, start, problem.testCases, { kind: "fails", testCase: "spike", probe: "burst", invariants: ["p99"] }, { probes }).verdict).toBe("holds");
    expect(seen[0].id).toBe("spike+burst");
    expect(() => checkClaim(sim, start, problem.testCases, { kind: "fails", probe: "nope", invariants: [] })).toThrow(/unknown probe/);
  });
});
