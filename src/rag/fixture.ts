// Tests only: a synthetic book laid out like `pdftotext -layout` output, so no test needs the real
// PDF or holds its text. Each sentence is 10 words; `topic` words make sections searchable.
import type { BookSource, OutlineItem } from "./chunk";

export const sentence = (topic: string, n: number) => `The ${topic} example number ${n} shows how systems behave here.`;

// A paragraph of `sentences` sentences, wrapped at about 8 words a line like a PDF column.
export function paragraph(topic: string, sentences: number, from = 0): string[] {
  const words = Array.from({ length: sentences }, (_, i) => sentence(topic, from + i)).join(" ").split(" ");
  const lines: string[] = [];
  for (let i = 0; i < words.length; i += 8) lines.push(words.slice(i, i + 8).join(" "));
  return lines;
}

// Pages as lists of lines; returns the BookSource the chunker reads.
export function book(pages: string[][], outline: OutlineItem[]): BookSource {
  return { pages: pages.map((p) => p.join("\n")), outline };
}

// A two-chapter book in one part, with a preface and a glossary that are not indexed.
//   p1 preface | p2 part I | p3-5 chapter 1 (intro, "Fan-Out" on p3, "Timelines" mid p4, notes on p5)
//   p6-7 chapter 2 ("Hash Indexes" on p6) | p8 glossary
export function fixtureBook(): BookSource {
  return book(
    [
      ["Preface", "", ...paragraph("preface", 5)],
      ["I. Foundations"],
      ["Chapter 1. Scaling Twitter", "and Other Stories", "", ...paragraph("intro", 4), "", "Fan-Out", ...paragraph("fanout", 20), "", ...paragraph("fanout", 20, 20), ""],
      [...paragraph("fanout", 30, 40), "", "Timelines", ...paragraph("timeline", 12), "", "ii"],
      [...paragraph("timeline", 3, 12), "", "Footnotes", "[1] A note that is not prose.", "", "References", "[1] Someone: a paper."],
      ["Chapter 2. Storage", "", ...paragraph("storage", 3), "", "Hash Indexes", ...paragraph("hashing", 6)],
      [...paragraph("hashing", 4, 6)],
      ["Glossary", "", ...paragraph("glossary", 5)],
    ],
    [
      { title: "Preface", page: 1, depth: 0 },
      { title: "I. Foundations", page: 2, depth: 0 },
      { title: "1. Scaling Twitter and Other Stories", page: 3, depth: 1 },
      { title: "Fan-Out", page: 3, depth: 2 },
      { title: "Timelines", page: 4, depth: 2 },
      { title: "2. Storage", page: 6, depth: 1 },
      { title: "Hash Indexes", page: 6, depth: 2 },
      { title: "Glossary", page: 8, depth: 0 },
    ],
  );
}

// A deterministic stand-in for the embedding model: words hashed into 768 buckets, normalised, so
// texts sharing words are near each other.
export function fakeEmbed(text: string): number[] {
  const v = new Array<number>(768).fill(0);
  for (const w of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    let h = 2166136261;
    for (const ch of w) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    v[(h >>> 0) % 768] += 1;
  }
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}
