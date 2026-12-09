import { describe, expect, it } from "vitest";
import { chunkBook } from "./chunk";
import { book, fixtureBook, paragraph } from "./fixture";

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

describe("chunkBook", () => {
  const chunks = chunkBook("demo", fixtureBook());

  it("indexes numbered chapters only, never a chunk across two of them", () => {
    expect([...new Set(chunks.map((c) => c.chapter))]).toEqual([1, 2]);
    expect(chunks.some((c) => /preface|glossary/.test(c.text))).toBe(false);
    for (const c of chunks) expect(c.text.includes("intro") && c.text.includes("storage")).toBe(false);
  });

  it("starts a chunk at each section heading, even mid-page, and leaves the heading out of the text", () => {
    expect(chunks.map((c) => c.section)).toEqual([
      "Scaling Twitter and Other Stories",
      "Fan-Out",
      "Fan-Out",
      "Timelines",
      "Storage",
      "Hash Indexes",
    ]);
    const timeline = chunks.find((c) => c.section === "Timelines")!;
    expect(timeline.text.startsWith("The timeline example number 0")).toBe(true);
    expect(chunks.every((c) => !/^(Fan-Out|Timelines|Chapter 1)/.test(c.text))).toBe(true);
  });

  it("keeps long sections to about 300-500 words, split at paragraph ends", () => {
    const fanout = chunks.filter((c) => c.section === "Fan-Out");
    expect(fanout.map((c) => words(c.text))).toEqual([400, 300]); // paragraphs of 200, 200, 300 words
  });

  it("records the PDF pages a chunk spans, across a page break inside a paragraph", () => {
    const fanout = chunks.filter((c) => c.section === "Fan-Out");
    expect(fanout.map((c) => [c.pageStart, c.pageEnd])).toEqual([[3, 3], [4, 4]]);
    const timeline = chunks.find((c) => c.section === "Timelines")!;
    expect([timeline.pageStart, timeline.pageEnd]).toEqual([4, 5]);
    const hashing = chunks.find((c) => c.section === "Hash Indexes")!;
    expect([hashing.pageStart, hashing.pageEnd]).toEqual([6, 7]);
  });

  it("stops a chapter at its footnotes and references", () => {
    expect(chunks.some((c) => /note that is not prose|Someone: a paper/.test(c.text))).toBe(false);
    expect(words(chunks.find((c) => c.section === "Timelines")!.text)).toBe(150);
  });

  it("keeps the printed page label when the page has one, and leaves it out of the text", () => {
    const timeline = chunks.find((c) => c.section === "Timelines")!;
    expect(timeline.printedPage).toBe("ii");
    expect(timeline.text).not.toMatch(/\bii\b/);
    expect(chunks.find((c) => c.section === "Hash Indexes")!.printedPage).toBeUndefined();
  });

  it("gives stable ids, numbered within each chapter", () => {
    expect(chunks.map((c) => c.id)).toEqual(["demo.ch1.001", "demo.ch1.002", "demo.ch1.003", "demo.ch1.004", "demo.ch2.001", "demo.ch2.002"]);
    expect(chunkBook("demo", fixtureBook())).toEqual(chunks);
  });

  it("splits a paragraph longer than the maximum at sentence ends", () => {
    const one = book([["Chapter 1. Long", "", ...paragraph("long", 120)]], [{ title: "1. Long", page: 1, depth: 0 }]);
    const sizes = chunkBook("x", one).map((c) => words(c.text));
    expect(sizes).toEqual([500, 500, 200]);
  });

  it("folds a short remainder into the chunk before it", () => {
    const one = book([["Chapter 1. Tail", "", ...paragraph("a", 45), "", ...paragraph("b", 5)]], [{ title: "1. Tail", page: 1, depth: 0 }]);
    expect(chunkBook("x", one).map((c) => words(c.text))).toEqual([500]);
  });
});
