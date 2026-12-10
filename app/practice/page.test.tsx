// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { loadProblems } from "@/src/problems/load";
import { catalogue, problemPage } from "@/src/practice/data";
import { lessonsFor } from "@/src/explainer/data";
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

  it("links each taught pattern to its first lesson step", () => {
    render(<PracticePage />);
    const taught = patterns.filter((p) => lessonsFor(p.id).length > 0);
    expect(taught.length).toBeGreaterThan(0);
    for (const p of taught) {
      const first = lessonsFor(p.id)[0];
      // Drawn twice, like every card: the graph and the narrow list.
      const links = screen.getAllByRole("link", { name: `Learn ${p.title} in chapter ${first.chapter}: ${first.title}` });
      expect(links).toHaveLength(2);
      expect(links[0].getAttribute("href")).toBe(first.href);
    }
    expect(screen.getAllByRole("link", { name: /^Learn / })).toHaveLength(taught.length * 2);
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

describe("every format plays", () => {
  it("lists every problem, count-graded ones included, each with a page", () => {
    const listed = new Set(catalogue().problems.map((p) => p.id));
    for (const p of loadProblems()) {
      expect(listed.has(p.id)).toBe(true);
      expect(problemPage(p.id)).not.toBeNull();
    }
  });
});
