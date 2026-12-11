import { describe, expect, it } from "vitest";
import { loadProblem } from "@/src/problems/load";
import { candidatesOf, checkLab, classifyLab, labTags, queryFor } from "./grade";
import { readPlan } from "./pg";

const p = loadProblem("which-index-holds-the-row");

describe("lab grading", () => {
  it("tags a choice by index name, and an empty one as none", () => {
    expect(labTags([])).toEqual(["index:none"]);
    expect(labTags(["CREATE INDEX b ON t (x)", "CREATE INDEX a ON t (y)"])).toEqual(["index:a", "index:b"]);
  });

  it("recognises the most specific design, and an unknown one as other", () => {
    const [cust, , cover] = p.approaches.map((a) => a.lab!.indexes[0]);
    expect(classifyLab(p, [cust, cover]).match).toEqual({ kind: "approach", id: "covering" });
    expect(classifyLab(p, ["CREATE INDEX odd ON orders (note)"]).match.kind).toBe("other");
  });

  it("uses the problem's query unless a chosen design answers from a view", () => {
    expect(queryFor(p, [])).toBe(p.lab!.pg!.query);
    const dash = loadProblem("daily-store-dashboard");
    const view = dash.approaches.find((a) => a.id === "materialised")!.lab!;
    expect(queryFor(dash, view.indexes)).toBe(view.query);
    expect(candidatesOf(dash)).toHaveLength(4);
  });

  it("checks rows, pages and plan steps, never time", () => {
    const e = readPlan({ "Node Type": "Limit", "Actual Rows": 10, "Actual Loops": 1, "Shared Hit Blocks": 3, Plans: [{ "Node Type": "Index Only Scan", "Index Name": "orders_covering", "Actual Rows": 10, "Actual Loops": 1, "Heap Fetches": 0, "Shared Hit Blocks": 3 }] }, 999);
    expect(checkLab(p.labChecks, e).map((v) => v.passed)).toEqual([true, true, true]);
  });
});
