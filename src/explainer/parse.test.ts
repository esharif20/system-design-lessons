import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadTerms } from "@/src/content";
import { bookShort, citation, findTerm, segments } from "./parse";

const lesson = readFileSync("content/ddia-1e/ch01/lesson.md", "utf8");
const terms = loadTerms("ddia-1e", 1);

describe("book terms", () => {
  it("bold terms in the lesson text find their entry in terms.json", () => {
    const texts = [...lesson.matchAll(/^\*\*Text\.\*\* (.+)$/gm)].map((m) => m[1]);
    const termSegs = texts.flatMap((t) => segments(t, terms)).filter((s) => s.kind === "term");
    expect(termSegs.length).toBeGreaterThanOrEqual(10);
    const found = termSegs.filter((s) => s.kind === "term" && s.term).length;
    expect(found / termSegs.length).toBeGreaterThan(0.8);
  });
  it("matches 'scale up' to 'scaling up' but not unrelated words", () => {
    expect(findTerm("scale up", terms)?.term).toBe("scaling up");
    expect(findTerm("banana split", terms)).toBeNull();
  });
  it("cites book, chapter and section, never the PDF page", () => {
    expect(bookShort("ddia-1e")).toBe("DDIA 1e");
    expect(citation(terms.find((t) => t.term === "load parameters")!.ref)).toBe("DDIA 1e, ch. 1, Describing Load");
    for (const t of terms) expect(citation(t.ref)).not.toMatch(/\bp\. ?\d/);
  });
});
