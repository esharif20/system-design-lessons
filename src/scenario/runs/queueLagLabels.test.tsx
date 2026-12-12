// @vitest-environment jsdom
// queue_lag_below in every place a check is put into words or numbers.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TestCase } from "@/src/contracts";
import { invariantVerdict } from "@/src/problems/claims";
import { chipStates, requirementChips } from "@/src/practice/workspace/requirements";
import { RunResults } from "@/src/scenario/RunResults";
import { simulate } from "@/src/sim";
import { load, withQueue } from "@/src/sim/__fixtures__/graphs";
import { fmt } from "@/src/slices/BuildMode";
import { checkLine } from "@/src/slices/doc";
import { caseResult, checkValue } from "@/src/slices/versions";

afterEach(cleanup);
const inv = { id: "lag", kind: "queue_lag_below" as const, ms: 500 };
const tc = TestCase.parse({ ...load(80, 60, 5), invariants: [inv] });
const r = simulate(withQueue(1), tc);

describe("queue_lag_below in the checks UI", () => {
  it("reads as words in the run results, chips and slice docs", () => {
    render(<RunResults mine={r} refs={[]} testCaseLabel={tc.label} checks={tc.invariants} />);
    expect(screen.getByText("Expected queue lag p99 under 500 ms")).toBeTruthy();
    const chips = requirementChips([tc]);
    expect(chips[0].label).toBe("queue lag p99 under 500 ms");
    expect(chipStates(chips, [tc], [r])[0]).toMatchObject({ status: "fail" });
    expect(checkLine(inv)).toBe("Queue lag p99 under 500 ms");
  });

  it("gives the slice run bar its number and a lower-is-better verdict", () => {
    const c = caseResult(tc, r);
    expect(checkValue(inv, c, 0)).toBe(r.queueLagMs!.p99Ms);
    expect(fmt("queue_lag_below", 1234)).toMatch(/ms|s$/);
    expect(invariantVerdict(inv, r.invariants[0])).toBe("fail");
  });

  it("names the operation wherever the check is for one", () => {
    const own = { ...inv, id: "own", op: "next_code" };
    const t2 = TestCase.parse({ ...tc, load: { ...tc.load, operations: [{ name: "next_code", share: 1, kind: "write" }] }, invariants: [inv, own] });
    const r2 = simulate(withQueue(1), t2);
    render(<RunResults mine={r2} refs={[]} testCaseLabel={t2.label} checks={t2.invariants} />);
    expect(screen.getByText("Expected next code queue lag p99 under 500 ms")).toBeTruthy();
    expect(requirementChips([t2])[1].label).toBe("next code queue lag p99 under 500 ms");
    expect(checkLine(own)).toBe("Next code: queue lag p99 under 500 ms");
    expect(checkValue(own, caseResult(t2, r2), 0)).toBe(r2.opLagMs!.next_code.p99Ms);
  });
});
