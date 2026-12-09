import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseLesson, sentences } from "./lesson";

const md = readFileSync("content/ddia-1e/ch01/lesson.md", "utf8");

describe("parseLesson", () => {
  const sections = parseLesson(md);

  it("reads the five sections and every step of chapter 1", () => {
    expect(sections.map((s) => s.title)).toEqual(["Thinking about data systems", "Reliability", "Scalability", "Maintainability", "Putting it together"]);
    const ids = sections.flatMap((s) => s.steps.map((x) => x.id));
    expect(ids.length).toBe((md.match(/^### Step /gm) ?? []).length);
    expect(ids).toContain("3.3");
  });

  it("fills every field of every step, and stops before the coverage table", () => {
    for (const s of sections.flatMap((x) => x.steps)) {
      for (const f of ["scene", "text", "key", "book", "ref"] as const) expect(s[f], `${s.id} ${f}`).not.toBe("");
      expect(s.ref).not.toMatch(/\|/);
    }
  });

  it("keeps the Twitter example where the book has it, under Describing Load", () => {
    const s33 = sections[2].steps.find((s) => s.id === "3.3")!;
    expect(s33.title).toBe("The Twitter load picture");
    expect(s33.book).toMatch(/4\.6k/);
    expect(s33.ref).toMatch(/Describing Load/);
  });

  it("splits text into sentences", () => {
    expect(sentences("One idea. Two ideas! A third (p. 3).")).toEqual(["One idea.", "Two ideas!", "A third (p. 3)."]);
  });
});
