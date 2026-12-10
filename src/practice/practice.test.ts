import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { problemFeedback } from "@/src/problems/feedback";
import { loadProblems } from "@/src/problems/load";
import { engine } from "@/src/sim";
import { ApproachCard } from "./ApproachCard";
import { capstones } from "./data";
import { filterProblems, type Summary } from "./filter";
import { linkTerms } from "./linkTerms";
import { parseProgress, record, EMPTY_PROGRESS } from "./progress";
import { layout } from "./roadmap";
import { plain } from "./Reveal";

describe("roadmap layout", () => {
  it("puts each pattern one column after its longest prerequisite chain", () => {
    const { nodes, cols, rows } = layout([
      { id: "a", needs: [] },
      { id: "b", needs: ["a"] },
      { id: "c", needs: ["a"] },
      { id: "d", needs: ["a", "b"] },
    ]);
    expect(nodes.map((n) => [n.id, n.col, n.row])).toEqual([["a", 0, 0], ["b", 1, 0], ["c", 1, 1], ["d", 2, 0]]);
    expect([cols, rows]).toEqual([3, 2]);
  });
});

describe("progress", () => {
  it("marks a problem solved only when it passed, and remembers each approach once", () => {
    const failed = record(EMPTY_PROGRESS, "x", "cache", false);
    expect(failed).toEqual({ solved: [], seen: { x: ["cache"] } });
    const passed = record(failed, "x", "cache", true);
    expect(passed).toEqual({ solved: ["x"], seen: { x: ["cache"] } });
    expect(record(passed, "x", null, true)).toEqual(passed);
  });

  it("survives a damaged store", () => {
    expect(parseProgress("{nope")).toEqual(EMPTY_PROGRESS);
    expect(parseProgress(null)).toEqual(EMPTY_PROGRESS);
    expect(parseProgress('{"solved":3}')).toEqual(EMPTY_PROGRESS);
  });
});

describe("problem filter", () => {
  const list: Summary[] = [
    { id: "a", title: "A", pattern: "P1", tier: "warmup", minutes: 5 },
    { id: "b", title: "B", pattern: "P2", tier: "core", minutes: 10 },
  ];
  it("filters by pattern, tier and time together", () => {
    expect(filterProblems(list, { pattern: "", tier: "", minutes: 0 })).toHaveLength(2);
    expect(filterProblems(list, { pattern: "P2", tier: "", minutes: 0 }).map((p) => p.id)).toEqual(["b"]);
    expect(filterProblems(list, { pattern: "", tier: "warmup", minutes: 5 }).map((p) => p.id)).toEqual(["a"]);
    expect(filterProblems(list, { pattern: "P2", tier: "", minutes: 5 })).toEqual([]);
  });
});

describe("term links", () => {
  const terms = [
    { term: "replica", definitionMd: "", ref: { book: "ddia-1e", chapter: 1, section: "x" } },
    { term: "read replica", definitionMd: "", ref: { book: "ddia-1e", chapter: 1, section: "x" } },
  ];
  it("bolds the first mention, longest term first, and leaves bold text alone", () => {
    expect(linkTerms("Add a read replica. The read replica lags.", terms)).toBe("Add a **read replica**. The read replica lags.");
    expect(linkTerms("**replica** and replicas", terms)).toBe("**replica** and replicas");
  });

  it("never shows a raw placeholder in a wrong design that was not run", () => {
    expect(plain("p99 reaches %{p99} ms")).toBe("p99 reaches the figure in the run ms");
  });
});

describe("capstones", () => {
  it("lists the live chapters' scenarios with their pages", () => {
    const list = capstones();
    expect(list.map((c) => c.href)).toContain("/books/ddia-1e/ch01/home-timeline");
    expect(list.every((c) => c.title)).toBe(true);
  });
});

describe("approach card", () => {
  it("names each approach, with every number filled in", () => {
    for (const p of loadProblems()) {
      for (const a of p.approaches) {
        if (!a.graph) continue; // count problems have no board yet
        const f = problemFeedback(engine, p, a.graph);
        const html = renderToStaticMarkup(createElement(ApproachCard, { feedback: f, unchanged: false, terms: [] }));
        expect(html).toContain(`Your approach: ${a.title}`);
        expect(html).not.toContain("%{");
      }
    }
  }, 60_000);
});
