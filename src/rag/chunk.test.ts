import { describe, expect, it } from "vitest";
import { chunkBook, footnotes, roman } from "./chunk";
import { book, fixtureBook, paragraph, sentence } from "./fixture";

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
    expect(words(chunks.find((c) => c.section === "Timelines")!.text)).toBe(151); // 15 sentences and the widow line "ii"
  });

  it("invents no printed page from a page's last line, and keeps that line in the text", () => {
    // The fixture's page 4 ends with a widow line "ii", and this book has no page labels.
    expect(chunks.every((c) => c.printedPage === undefined)).toBe(true);
    expect(chunks.find((c) => c.section === "Timelines")!.text).toMatch(/\bii\b/);
    const ends = book(
      [["Chapter 1. Ends", "", ...paragraph("a", 2), "", "1000"], [...paragraph("b", 2), "", "civil"], [...paragraph("c", 2)]],
      [{ title: "1. Ends", page: 1, depth: 0 }],
    );
    const [only] = chunkBook("x", ends);
    expect(only.printedPage).toBeUndefined();
    expect(only.text).toMatch(/\b1000\b[\s\S]*\bcivil\b/);
  });

  it("takes printed page numbers only when they run in sequence across neighbouring pages", () => {
    const pages = [41, 42, 43].map((n, i) => [...(i === 0 ? ["Chapter 1. Numbered", ""] : []), ...paragraph(`p${n}`, 2), "", String(n)]);
    const numbered = chunkBook("x", book(pages, [{ title: "1. Numbered", page: 1, depth: 0 }]));
    expect(numbered[0].printedPage).toBe("41");
    expect(numbered[0].text).not.toMatch(/\b4[123]\b/);
  });

  it("finds a section heading wrapped over two lines, on the same page as the one before", () => {
    const wrapped = book(
      [["Chapter 1. Wrap", "", "First Part", ...paragraph("first", 3), "", "Operability: Making Life", "Easy for Operations", ...paragraph("second", 3)]],
      [
        { title: "1. Wrap", page: 1, depth: 0 },
        { title: "First Part", page: 1, depth: 1 },
        { title: "Operability: Making Life Easy for Operations", page: 1, depth: 1 },
      ],
    );
    const cs = chunkBook("x", wrapped);
    expect(cs.map((c) => [c.section, c.text.split(" ")[1]])).toEqual([
      ["First Part", "first"],
      ["Operability: Making Life Easy for Operations", "second"],
    ]);
  });

  it("keeps the earlier section's text when a heading cannot be found on its page", () => {
    const missing = book(
      [["Chapter 1. Miss", "", "Found", ...paragraph("found", 3), "", ...paragraph("more", 2)], [...paragraph("later", 2)]],
      [
        { title: "1. Miss", page: 1, depth: 0 },
        { title: "Found", page: 1, depth: 1 },
        { title: "Not Printed Anywhere", page: 1, depth: 1 },
      ],
    );
    const cs = chunkBook("x", missing);
    const found = cs.find((c) => c.section === "Found")!;
    expect(found.text).toMatch(/found[\s\S]*more/);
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

// The book's footnote forms (GH-40): a marker glued to punctuation ("tables.iv"), glued to a letter
// ("Linuxv"), followed by a dash ("fan-outii—each"), and a shorter marker inside a longer one.
describe("footnotes", () => {
  const notes = (...ns: string[]) => ns;
  const src = book(
    [
      ["Chapter 1. Models", "", `${sentence("intro", 0)} Joins were made at insert time.i`],
      ["Graphs", "", `A graph keeps a wiki of facts on fan-outii—each edge. ${sentence("graph", 1)}`, "", `Codd allowed nested tables.iv ${sentence("graph", 2)}`],
      ["Clocks", "", `Leap seconds crashed Linuxv in 2012. ${sentence("clock", 3)} Not vi, nor xiv, nor vii alone.`, "", ""],
      [
        "Footnotes",
        ...notes("i Foreign keys are optional", "", "and checked at query time.", "ii Fan-out is borrowed", "from electronics.", "iii Unused note.", "iv Codd called them nonsimple", "domains.", "v A clock note."),
        "",
        "References",
        "[1] Someone: a paper.",
      ],
      ["Chapter 2. Next", "", sentence("next", 0)],
    ],
    [
      { title: "1. Models", page: 1, depth: 1 },
      { title: "Graphs", page: 2, depth: 2 },
      { title: "Clocks", page: 3, depth: 2 },
      { title: "2. Next", page: 5, depth: 1 },
    ],
  );
  const unplaced: string[] = [];
  const chunks = chunkBook("demo", src, { minWords: 5, maxWords: 40, onUnplacedFootnote: (ch, m) => unplaced.push(`${ch}:${m}`) });
  const holder = (marker: string) => chunks.filter((c) => c.text.includes(`Footnote ${marker}:`)).map((c) => c.section);

  it("numbers markers in lowercase roman", () => {
    expect([1, 2, 3, 4, 5, 8, 9, 11, 14].map(roman)).toEqual(["i", "ii", "iii", "iv", "v", "viii", "ix", "xi", "xiv"]);
  });

  it("reads each footnote whole, across wrapped lines and blank lines", () => {
    const lines = ["i One", "", "two.", "ii Three.", "iii Four", "v not a new note"].map((text) => ({ page: 1, text }));
    expect(footnotes(lines)).toEqual([
      { marker: "i", text: "One two." },
      { marker: "ii", text: "Three." },
      { marker: "iii", text: "Four v not a new note" },
    ]);
  });

  it("puts each footnote in the chunk of the section holding its marker", () => {
    expect(holder("i")).toEqual(["Models"]);
    expect(holder("ii")).toEqual(["Graphs"]); // after a letter, before a dash; "wiki" is passed over
    expect(holder("iv")).toEqual(["Graphs"]);
    expect(holder("v")).toEqual(["Clocks"]); // "Linuxv", while "tables.iv" stays note iv
    const iv = chunks.find((c) => c.text.includes("Footnote iv:"))!;
    expect(iv.text).toContain("nested tables.iv"); // the chunk with the marker, not just its section
    expect(iv.text).toContain("Footnote iv: Codd called them nonsimple domains.");
  });

  it("reports a footnote whose marker is not in the prose, and indexes no reference", () => {
    expect(unplaced).toEqual(["1:iii"]);
    expect(chunks.some((c) => /Someone: a paper|Footnote iii/.test(c.text))).toBe(false);
    expect(chunks.filter((c) => c.chapter === 2).map((c) => c.text)).toEqual([sentence("next", 0)]);
  });

  it("keeps a chunk's pages where its prose is", () => {
    const graphs = chunks.filter((c) => c.section === "Graphs");
    expect(graphs.every((c) => c.pageStart === 2 && c.pageEnd === 2)).toBe(true);
  });
});

