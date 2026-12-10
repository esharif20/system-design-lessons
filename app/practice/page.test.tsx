// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { loadProblems } from "@/src/problems/load";
import { catalogue, problemPage } from "@/src/practice/data";
import PracticePage from "./page";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("/practice", () => {
  const { patterns, problems } = catalogue();

  it("shows every pattern, with no count for those without problems", () => {
    render(<PracticePage />);
    const roadmap = screen.getByRole("region", { name: "Patterns" });
    for (const p of patterns) expect(within(roadmap).getAllByText(p.title).length).toBeGreaterThan(0);
    const empty = patterns.filter((p) => !problems.some((x) => x.pattern === p.id)).length;
    // Drawn twice: the graph for wide screens and the list for narrow ones.
    expect(within(roadmap).queryAllByText("Coming soon")).toHaveLength(empty * 2);
  });

  it("links each problem, filters by tier and keeps the capstones", () => {
    render(<PracticePage />);
    for (const p of problems) expect(screen.getByRole("link", { name: new RegExp(p.title) }).getAttribute("href")).toBe(`/practice/${p.id}`);
    fireEvent.change(screen.getByLabelText("Tier"), { target: { value: "stretch" } });
    for (const p of problems.filter((x) => x.tier !== "stretch")) expect(screen.queryByRole("link", { name: new RegExp(p.title) })).toBeNull();
    expect(within(screen.getByRole("region", { name: "Capstones" })).getAllByRole("link").length).toBeGreaterThan(0);
  });

  it("counts what this browser has solved", () => {
    window.localStorage.setItem("sdm:practice", JSON.stringify({ solved: [problems[0].id], seen: {} }));
    render(<PracticePage />);
    expect(screen.getByText("Solved")).toBeTruthy();
  });

  it("never sends a PDF page number to the browser", () => {
    for (const p of problems) expect(JSON.stringify(problemPage(p.id))).not.toContain('"page":');
    expect(problemPage("no-such-problem")).toBeNull();
  });
});

describe("problems the page cannot play yet", () => {
  it("leaves count-graded problems out of the catalogue and their pages", () => {
    const listed = new Set(catalogue().problems.map((p) => p.id));
    for (const p of loadProblems().filter((x) => x.grading === "model")) {
      expect(listed.has(p.id)).toBe(false);
      expect(problemPage(p.id)).toBeNull();
    }
  });
});
