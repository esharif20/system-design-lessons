import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadBook, loadTerms } from "@/src/content";
import { Terms } from "@/src/contracts/scenario";
import { findTerm } from "@/src/explainer/parse";
import { parseLesson, sentences } from "@/src/scene/lesson";
import { CHAPTERS } from "@/src/scene/chapters";

const BOOK = "ddia-1e";
const md = readFileSync("content/ddia-1e/ch02/lesson.md", "utf8");
const sections = parseLesson(md);
const steps = sections.flatMap((s) => s.steps);
const terms = loadTerms(BOOK, 2);

// The chapter's headings as the indexed book has them: a citation must name one, or rag:cite
// marks the claim wrong_section. "Comparison to document databases" and the like are not here:
// the index folds sub-sub-headings into their parent section.
const SECTIONS = [
  "Data Models and Query Languages",
  "Relational Model Versus Document Model",
  "The Birth of NoSQL",
  "The Object-Relational Mismatch",
  "Many-to-One and Many-to-Many Relationships",
  "Are Document Databases Repeating History?",
  "Relational Versus Document Databases Today",
  "Query Languages for Data",
  "Declarative Queries on the Web",
  "MapReduce Querying",
  "Graph-Like Data Models",
  "Property Graphs",
  "The Cypher Query Language",
  "Graph Queries in SQL",
  "Triple-Stores and SPARQL",
  "The Foundation: Datalog",
  "Summary",
];
const SCENES = ["layers", "resume", "normalise", "history", "schema", "declarative", "graph", "graph-in-sql", "triples-datalog"];
const bold = (text: string) => [...text.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => m[1]);

describe("chapter 2 lesson", () => {
  it("has seven sections with every field of every step filled", () => {
    expect(sections).toHaveLength(7);
    expect(steps.length).toBe((md.match(/^### Step /gm) ?? []).length);
    for (const s of steps) for (const f of ["scene", "text", "key", "book", "ref"] as const) expect(s[f], `${s.id} ${f}`).not.toBe("");
  });

  it("keeps each step's text to two to four sentences", () => {
    for (const s of steps) expect(sentences(s.text).length, s.id).toBeGreaterThanOrEqual(2);
    for (const s of steps) expect(sentences(s.text).length, s.id).toBeLessThanOrEqual(4);
  });

  it("cites every step by chapter and a real section, never by page", () => {
    for (const s of steps) {
      const m = /^DDIA 1e, ch\. 2, (.+?)\.?$/.exec(s.ref);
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
    for (const needle of [/résumé/, /region_id/, /IMS/, /CODASYL/, /li\.selected > p/, /XPath/, /\[3, 4\]/, /Lucy/, /Alain/, /Cypher/, /SPARQL/, /within_recursive/]) {
      expect(md).toMatch(needle);
    }
  });
});

describe("chapter 2 terms", () => {
  it("parse, and cite chapter 2 by a real section", () => {
    expect(() => Terms.parse(terms)).not.toThrow();
    for (const t of terms) {
      expect(t.ref).toMatchObject({ book: BOOK, chapter: 2 });
      expect(SECTIONS, t.term).toContain(t.ref.section);
    }
  });

  // findTerm matches on 4-letter stems and takes the first hit, so two terms whose words share
  // stems ("many-to-one" and "many-to-many") would give one bold span the other's popover.
  it("gives every bold span in the lesson exactly one term", () => {
    const spans = new Set(steps.flatMap((s) => [s.text, s.key, s.book].flatMap(bold)));
    for (const span of spans) {
      const hits = terms.filter((t) => findTerm(span, [t]));
      expect(hits.map((t) => t.term), span).toHaveLength(1);
    }
  });
});

describe("chapter 2 registration", () => {
  it("is a scene-led chapter whose scene blocks cover its lesson steps", () => {
    const ids = new Set(parseLesson(readFileSync("content/ddia-1e/ch02/lesson.md", "utf8")).flatMap((x) => x.steps.map((st) => st.id)));
    for (const b of CHAPTERS["ddia-1e/2"].blocks) for (const id of b.covers) expect(ids, `${b.scene.id} covers ${id}`).toContain(id);
  });

  // Chapter 2 goes live only after its scenes, scenarios and audit (Lead, 9 Dec 2026).
  it("is live", () => {
    expect(loadBook(BOOK).chapters.find((c) => c.n === 2)?.status).toBe("live");
  });
});

describe("chapter 2 query languages step", () => {
  const step = CHAPTERS["ddia-1e/2"].blocks.flatMap((b) => b.scene.steps).find((s) => s.id === "languages")!;

  it("lights the models that fit each task, and says how every model would go", () => {
    const options = step.whatIf!.options;
    expect(options.map((o) => [o.id, o.highlight])).toEqual([["profile", ["doc"]], ["report", ["tbl", "doc"]], ["friends", ["graph"]], ["emigrants", ["graph"]]]);
    for (const o of options) {
      expect(Object.keys(o.tags!).sort(), o.id).toEqual(["doc", "graph", "tbl"]);
      const active = Object.entries(o.links!).filter(([, style]) => style === "active").map(([id]) => id.slice(2));
      expect(active.sort(), o.id).toEqual([...o.highlight!].sort());
    }
  });
});
