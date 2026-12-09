// Scenario content. A scenario is two files in content/<book>/<chapter>/scenarios/<id>/:
//   scenario.json  public, may ship to the browser
//   hidden.json    server-only: fact sheet, estimate bands, rubric. Only server code imports it
//                  (through src/content/hidden.ts, which imports "server-only").
import { z } from "zod";
import { ComponentType } from "./components";
import { DesignGraph } from "./graph";
import { TestCase } from "./sim";

// `page` is the page in our PDF (books/<book>.pdf, a calibre ebook without print page numbers), used
// by the citation check against the index. People see the chapter and `section` heading instead,
// e.g. "DDIA 1e, ch. 1, Describing Load", which holds for every printing.
export const PageRef = z.object({
  book: z.string(),
  chapter: z.number().int(),
  page: z.number().int().positive(),
  section: z.string().optional(), // required for new content; optional only until chapter 1 is updated
});

export const ReferenceSolution = z.object({
  id: z.string(),
  rank: z.number().int().positive(), // 1 = worst; the reveal runs from worst to best
  title: z.string(),
  graph: DesignGraph,
  whyMd: z.string(), // original writing: why it wins or loses
  refs: z.array(PageRef).default([]),
  // Our own reasoning beyond the book (e.g. an AI-native design): the citation check (rag:cite)
  // reports it as "ours" instead of judging it against the book.
  ours: z.boolean().optional(),
});

export const ScenarioPublic = z.object({
  id: z.string(),
  book: z.string(), // "ddia-1e"
  chapter: z.number().int().positive(),
  kind: z.enum(["classic", "ai_native"]),
  title: z.string(),
  timeLimitMin: z.number().int().positive(),
  briefMd: z.string(),
  palette: z.array(ComponentType), // components offered on the whiteboard
  estimates: z.array(z.object({ id: z.string(), label: z.string(), unit: z.string() })),
  testCases: z.array(TestCase).min(1),
  referenceSolutions: z.array(ReferenceSolution).min(1),
  concepts: z.array(z.object({ term: z.string(), ref: PageRef })),
});
export type ScenarioPublic = z.infer<typeof ScenarioPublic>;

export const ScenarioHidden = z.object({
  id: z.string(), // same as the public id
  facts: z.array(
    z.object({
      id: z.string(),
      topic: z.string(), // what a question must be about to earn it
      answer: z.string(), // the only text the clarify model may answer from
      matters: z.boolean(), // counts towards the clarify score
    }),
  ),
  estimateBands: z.array(z.object({ id: z.string(), low: z.number(), high: z.number() })), // ids match ScenarioPublic.estimates
  rubric: z.array(
    z.object({
      id: z.string(),
      check: z.string(), // a binary statement the grader marks pass or fail
      guide: z.string(), // what a pass looks like; for the grader, never shown before submit
      component: ComponentType.optional(), // check is about this kind of component; the grader names the node
    }),
  ),
});
export type ScenarioHidden = z.infer<typeof ScenarioHidden>;

// content/<book>/book.json
export const Book = z.object({
  id: z.string(),
  title: z.string(),
  edition: z.string(),
  chapters: z.array(
    z.object({ n: z.number().int().positive(), title: z.string(), status: z.enum(["live", "coming"]) }),
  ),
});
export type Book = z.infer<typeof Book>;

// content/<book>/chNN/terms.json: key terms in the book's words, definitions in our own words.
export const Terms = z.array(z.object({ term: z.string(), definitionMd: z.string(), ref: PageRef }));
