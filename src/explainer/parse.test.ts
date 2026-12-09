import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadTerms } from "@/src/content";
import { bookShort, citation, findTerm, parseExplainer, segments } from "./parse";

const mdx = readFileSync("content/ddia-1e/ch01/explainer.mdx", "utf8");
const terms = loadTerms("ddia-1e", 1);

describe("explainer parser", () => {
  const ex = parseExplainer(mdx);
  it("reads the real chapter: title, four sections, three diagrams in order", () => {
    expect(ex.title).toBe("Load, response time and the tail");
    expect(ex.sections.map((s) => s.title)).toEqual([
      "Say what the load is",
      "Describe performance with a distribution",
      "Many calls make the tail likely",
      "Coping with growth",
    ]);
    const ids = ex.sections.flatMap((s) => s.blocks).filter((b) => b.type === "diagram").map((b) => (b as { id: string }).id);
    expect(ids).toEqual(["load-parameters", "percentiles", "fanout"]);
  });
  it("every bold term in the prose finds its entry in terms.json", () => {
    const bolds = ex.sections.flatMap((s) => s.blocks).flatMap((b) => (b.type === "p" ? segments(b.text, terms) : []));
    const termSegs = bolds.filter((s) => s.kind === "term");
    expect(termSegs.length).toBeGreaterThanOrEqual(10);
    for (const s of termSegs) expect(s.kind === "term" && s.term, s.text).toBeTruthy();
  });
  it("matches 'scale up' to 'scaling up' but not unrelated words", () => {
    expect(findTerm("scale up", terms)?.term).toBe("scaling up");
    expect(findTerm("banana split", terms)).toBeNull();
  });
  it("cites book, chapter, section and page", () => {
    expect(bookShort("ddia-1e")).toBe("DDIA 1e");
    expect(citation(terms.find((t) => t.term === "load parameters")!.ref)).toBe("DDIA 1e, ch. 1, Describing Load, p. 29");
  });
});
