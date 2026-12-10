import { describe, expect, it } from "vitest";
import { countCosts } from "@/src/sim/counts";
import { model, modelProblem } from "./__fixtures__/modelProblem";
import { problem } from "./__fixtures__/problem";
import { checkResults, countValues, modelClaimHolds, modelFeedback } from "./model";

describe("modelFeedback", () => {
  it("counts, checks, classifies and renders the matched approach's lines", () => {
    const f = modelFeedback(modelProblem, model("reference"));
    expect(f.match).toEqual({ kind: "approach", id: "refs" });
    expect(f.checks).toEqual([{ id: "cheap-rename", label: "A rename rewrites one record", pass: true, actual: 1, max: 1 }]);
    expect(f.passed).toBe(true);
    expect(f.lines.map((l) => l.md)).toEqual(["Rename rewrites 1."]);
    expect(f.gaps).toEqual([]);
  });

  it("names a wrong design with its numbers, and tags the failed checks", () => {
    const f = modelFeedback(modelProblem, model("copied"));
    expect(f.match).toEqual({ kind: "wrong", id: "copy" });
    expect(f.tags).toContain("fails:counts.cheap-rename");
    expect(f.whyMd).toMatch(/^Rewrites \d+\.$/);
    expect(f.passed).toBe(false);
  });

  it("reports an invalid model and gaps against the domain without throwing", () => {
    expect(modelFeedback(modelProblem, { stores: [] }).error).toMatch(/not valid/);
    const partial = { ...model("reference"), relationships: [] };
    expect(modelFeedback(modelProblem, partial).gaps).toEqual(["relationship author has no storage"]);
    expect(() => modelFeedback(problem, model("reference"))).toThrow(/not graded by counts/);
  });
});

describe("checks and claims", () => {
  const counts = countCosts(model("copied") as never, modelProblem.workload!);
  const checks = checkResults(modelProblem.checks, counts);
  it("fails a check on an operation the model cannot answer", () => {
    const broken = counts.map((c) => (c.op === "rename-user" ? { ...c, error: "missing" } : c));
    expect(checkResults(modelProblem.checks, broken)[0]).toMatchObject({ pass: false, actual: Infinity });
  });

  it("holds fails claims on the exact set, and count claims within their bounds", () => {
    const n = counts.find((c) => c.op === "rename-user")!.copiesUpdated;
    expect(modelClaimHolds({ kind: "fails", invariants: ["cheap-rename"] }, counts, checks)).toBe(true);
    expect(modelClaimHolds({ kind: "fails", invariants: [] }, counts, checks)).toBe(false);
    expect(modelClaimHolds({ kind: "count", op: "rename-user", metric: "copiesUpdated", min: n, max: n }, counts, checks)).toBe(true);
    expect(modelClaimHolds({ kind: "count", op: "rename-user", metric: "copiesUpdated", max: n - 1 }, counts, checks)).toBe(false);
    expect(() => modelClaimHolds({ kind: "bottleneck", nodeType: "database" }, counts, checks)).toThrow(/simulator/);
    expect(countValues(counts)["read-post.roundTrips"]).toBe(1);
  });
});
