// @vitest-environment jsdom
// GH-105: the bar for the learner's level shows beside the check, and a code-marked line says so.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { EndScreen } from "./EndScreen";

afterEach(cleanup);
const base = { estimates: [], invariantsPassed: 0, invariantsTotal: 0, factsAsked: 0, factsThatMatter: 0 };

it("shows the returned bar and marks code-graded lines", () => {
  const grade = { code: base, rubric: [{ id: "r_cache", pass: true, critique: "Reads through a cache.", by: "code" as const, bar: "BAR-FOR-MID" }, { id: "r_code", pass: false, critique: "No." }], validated: false as const };
  const { container } = render(<EndScreen grade={grade} nodeLabel={(id) => id} />);
  expect(container.textContent).toContain("What a pass looks like: BAR-FOR-MID");
  expect(container.textContent?.match(/What a pass looks like/g)).toHaveLength(1);
  expect(screen.getByText("marked by code")).toBeTruthy();
});

it("a disguised twin builds its reveal line from the slice it points at", async () => {
  const { revealLineFor } = await import("./view");
  expect(revealLineFor("URL shortener", "Cache the hot links")).toBe("This was the URL shortener's lesson: Cache the hot links.");
});
