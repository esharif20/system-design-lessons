import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadBook, loadTerms } from "@/src/content";
import { Terms } from "@/src/contracts/scenario";
import { findTerm } from "@/src/explainer/parse";
import { parseLesson, sentences } from "@/src/scene/lesson";

const BOOK = "ddia-1e";
const md = readFileSync("content/ddia-1e/ch03/lesson.md", "utf8");
const sections = parseLesson(md);
const steps = sections.flatMap((s) => s.steps);
const terms = loadTerms(BOOK, 3);

// The chapter's headings as the indexed book has them (the PDF outline, depth 0 to 2): a citation
// must name one, or rag:cite marks the claim wrong_section. Sub-headings such as "Making B-trees
// reliable" are folded into their parent.
const SECTIONS = [
  "Storage and Retrieval",
  "Data Structures That Power Your Database",
  "Hash Indexes",
  "SSTables and LSM-Trees",
  "B-Trees",
  "Comparing B-Trees and LSM-Trees",
  "Other Indexing Structures",
  "Transaction Processing or Analytics?",
  "Data Warehousing",
  "Stars and Snowflakes: Schemas for Analytics",
  "Column-Oriented Storage",
  "Column Compression",
  "Sort Order in Column Storage",
  "Writing to Column-Oriented Storage",
  "Aggregation: Data Cubes and Materialized Views",
  "Summary",
];
// Fixed step ids (plan, M11): chapter 3's scene blocks bind `covers` to these.
const STEP_IDS = [
  "1.1", "1.2", "2.1", "2.2", "2.3", "2.4", "3.1", "3.2", "3.3", "3.4", "3.5", "3.6", "4.1", "4.2", "4.3", "4.4", "4.5",
  "5.1", "5.2", "5.3", "6.1", "6.2", "6.3", "6.4", "6.5", "7.1", "7.2", "7.3", "8.1", "8.2", "8.3", "8.4", "8.5", "8.6", "9.1",
];
const SCENES = ["append-log", "compaction", "sstable", "lsm-engine", "btree", "btree-crash", "btree-vs-lsm", "index-shapes", "in-memory", "warehouse", "column-store"];
const bold = (text: string) => [...text.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => m[1]);

describe("chapter 3 lesson", () => {
  it("has the plan's nine sections and fixed step ids, every field filled", () => {
    expect(sections.map((s) => s.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(steps.map((s) => s.id)).toEqual(STEP_IDS);
    for (const s of steps) for (const f of ["scene", "text", "key", "book", "ref"] as const) expect(s[f], `${s.id} ${f}`).not.toBe("");
  });

  it("keeps each step's text to two to four sentences", () => {
    for (const s of steps) expect(sentences(s.text).length, s.id).toBeGreaterThanOrEqual(2);
    for (const s of steps) expect(sentences(s.text).length, s.id).toBeLessThanOrEqual(4);
  });

  it("cites every step by chapter and a real section, never by page", () => {
    for (const s of steps) {
      const m = /^DDIA 1e, ch\. 3, (.+?)\.?$/.exec(s.ref);
      expect(m, `${s.id}: ${s.ref}`).not.toBeNull();
      expect(SECTIONS, s.id).toContain(m![1]);
    }
    expect(md).not.toMatch(/\bp\.\s*\d|\bpages?\s+\d/i);
  });

  it("puts every planned scene somewhere, and names no other", () => {
    const used = new Set(steps.flatMap((s) => [...s.scene.matchAll(/`([a-z-]+)`/g)].map((m) => m[1])));
    expect([...used].sort()).toEqual([...SCENES].sort());
  });

  it("keeps the book's named examples", () => {
    for (const needle of [
      /db_set/, /db_get/, /Exploratorium/, /offset 64/, /cat video/, /purr 2114/, /handiwork 45521/, /handbag 102134/,
      /251/, /334/, /337/, /256 TB/, /kitty00000/, /51\.4946/, /phone book/, /Fig 3-8|truck driver/, /fact_sales/,
      /Fish food/, /Example 3-1/, /5, 4, 3, 3/, /product_sk IN \(30, 68, 69\)/, /40710\.53/, /\$100/,
    ]) expect(md).toMatch(needle);
  });

  // Hard parts: where the book hedges, the lesson hedges; the 256 TB working is ours and says so.
  it("keeps the book's hedges and marks our reconstruction", () => {
    for (const needle of [/at least twice/, /sometimes lower/, /thought to be faster/, /typically do not/, /not always clear-cut/, /often preferred/, /mostly row-oriented/, /depends on the case/, /as of the 2017 text/i]) {
      expect(md).toMatch(needle);
    }
    expect(md).toMatch(/Our reconstruction, not the book's/);
  });
});

describe("chapter 3 terms", () => {
  it("parse, and cite chapter 3 by a real section and page", () => {
    expect(() => Terms.parse(terms)).not.toThrow();
    for (const t of terms) {
      expect(t.ref).toMatchObject({ book: BOOK, chapter: 3 });
      expect(SECTIONS, t.term).toContain(t.ref.section);
      expect(t.ref.page, t.term).toBeGreaterThanOrEqual(102);
      expect(t.ref.page, t.term).toBeLessThanOrEqual(147);
    }
  });

  // findTerm matches on 4-letter stems, so two terms sharing stems would give one bold span the other's popover.
  it("gives every bold span in the lesson exactly one term", () => {
    const spans = new Set(steps.flatMap((s) => [s.text, s.key, s.book].flatMap(bold)));
    for (const span of spans) {
      const hits = terms.filter((t) => findTerm(span, [t]));
      expect(hits.map((t) => t.term), span).toHaveLength(1);
    }
  });
});

describe("chapter 3 in the book", () => {
  // The Lead flips it to live at release, once scenes and the audit are in.
  it("stays coming until release", () => {
    expect(loadBook(BOOK).chapters.find((c) => c.n === 3)?.status).toBe("coming");
  });
});
