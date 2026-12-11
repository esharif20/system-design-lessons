import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { problemFeedback } from "@/src/problems/feedback";
import { loadProblems } from "@/src/problems/load";
import { engine } from "@/src/sim";
import { ApproachCard } from "./ApproachCard";
import { capstones } from "./data";
import { countFor, matches, NO_FILTER, parseFilter, statusOf, toQuery, type Filter, type Row } from "./filter";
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
  const row = (id: string, over: Partial<Row> = {}): Row => ({ id, title: id, pattern: "P1", tier: "warmup", minutes: 5, format: "fix", approaches: [], status: "new", solved: false, ...over });
  const rows = [row("a"), row("b", { pattern: "P2", tier: "core", minutes: 10, status: "due" })];
  const ids = (f: Partial<Filter>) => rows.filter((r) => matches(r, { ...NO_FILTER, ...f })).map((r) => r.id);

  it("filters by every group together", () => {
    expect(ids({})).toEqual(["a", "b"]);
    expect(ids({ pattern: "P2", status: "due" })).toEqual(["b"]);
    expect(ids({ tier: "warmup", time: "5" })).toEqual(["a"]);
    expect(ids({ pattern: "P2", time: "5" })).toEqual([]);
    expect(countFor(rows, { ...NO_FILTER, tier: "core" }, "status", "new")).toBe(0);
  });

  it("round-trips through the URL", () => {
    const f = { ...NO_FILTER, status: "due", time: "10" };
    expect(toQuery(f)).toBe("?status=due&time=10");
    expect(parseFilter(new URLSearchParams(toQuery(f)))).toEqual(f);
    expect(toQuery(NO_FILTER)).toBe("");
  });

  it("ranks due over solved over tried over new", () => {
    const solved = { solved: ["x"], seen: {} };
    expect(statusOf("x", new Set(["x"]), solved, {})).toBe("due");
    expect(statusOf("x", new Set(), solved, { x: true })).toBe("solved");
    // A question's pass is only in the last-attempt record.
    expect(statusOf("y", new Set(), solved, { y: false })).toBe("solved");
    expect(statusOf("y", new Set(), solved, { y: true })).toBe("tried");
    expect(statusOf("y", new Set(), solved, {})).toBe("new");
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
