// Splits a book into section-sized chunks. Input is the text of each PDF page (pdftotext -layout)
// and the PDF's outline; output keeps the PDF page range of every chunk. Pure: no file or model.
import type { Chunk } from "./types";

export type OutlineItem = { title: string; page: number; depth: number }; // page is 1-based, a PDF page
export type BookSource = { pages: string[]; outline: OutlineItem[] };
export type ChunkOpts = { minWords?: number; maxWords?: number };

// A numbered outline entry ("1. Reliable, Scalable, ...") is a chapter; the preface, parts, glossary
// and index are not indexed.
const CHAPTER = /^(\d+)\.\s+(.+)$/;
// The end matter of each chapter: notes and the reference list are not the book's prose.
const END_MATTER = new Set(["footnotes", "references"]);
// A page's last line when it is only a page label (arabic or roman), as printed books carry.
const PAGE_LABEL = /^(\d{1,4}|[ivxlcdm]{1,8})$/i;

const norm = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();
const wordCount = (s: string) => (s ? s.split(" ").length : 0);

type Line = { page: number; text: string };
type Unit = { text: string; pageStart: number; pageEnd: number; paragraphEnd: boolean };

export function chunkBook(book: string, src: BookSource, opts: ChunkOpts = {}): Omit<Chunk, "context">[] {
  const minWords = opts.minWords ?? 300;
  const maxWords = opts.maxWords ?? 500;
  const { lines, labels } = pageLines(src.pages);
  const out: Omit<Chunk, "context">[] = [];

  src.outline.forEach((item, i) => {
    const m = CHAPTER.exec(item.title.trim());
    if (!m) return;
    const chapter = Number(m[1]);
    let end = src.outline.findIndex((o, j) => j > i && o.depth <= item.depth);
    if (end < 0) end = src.outline.length;
    const sections = src.outline.slice(i, end);

    // Where each heading sits in the line stream, in order; a heading not found starts at its page.
    let cursor = firstLineOf(lines, item.page);
    const starts = sections.map((s, k) => {
      const at = k === 0 ? findChapterHeading(lines, cursor, s.page, m[2]) : findHeading(lines, cursor, s.page, s.title);
      cursor = at.from;
      return at;
    });
    const next = src.outline[end];
    let stop = next ? findHeading(lines, cursor, next.page, next.title).from : lines.length;
    const endMatter = lines.findIndex((l, j) => j >= starts[0].from && j < stop && END_MATTER.has(norm(l.text)));
    if (endMatter >= 0) stop = endMatter;

    let seq = 0;
    sections.forEach((s, k) => {
      const from = Math.min(starts[k].body, stop);
      const to = Math.min(k + 1 < starts.length ? starts[k + 1].from : stop, stop);
      const section = k === 0 ? m[2].trim() : s.title.trim();
      for (const piece of pack(units(lines.slice(from, to)), minWords, maxWords)) {
        const label = labels.get(piece.pageStart);
        out.push({
          id: `${book}.ch${chapter}.${String(++seq).padStart(3, "0")}`,
          book,
          chapter,
          section,
          pageStart: piece.pageStart,
          pageEnd: piece.pageEnd,
          ...(label ? { printedPage: label } : {}),
          text: piece.text,
        });
      }
    });
  });
  return out;
}

// Every line of the book with its page, page labels removed (and kept by page).
function pageLines(pages: string[]): { lines: Line[]; labels: Map<number, string> } {
  const lines: Line[] = [];
  const labels = new Map<number, string>();
  pages.forEach((raw, idx) => {
    const page = idx + 1;
    const pageText = raw.split("\n").map((l) => l.replace(/\s+/g, " ").trim());
    let last = pageText.length - 1;
    while (last >= 0 && !pageText[last]) last--;
    if (last >= 0 && PAGE_LABEL.test(pageText[last])) {
      labels.set(page, pageText[last]);
      pageText[last] = "";
    }
    for (const text of pageText) lines.push({ page, text });
  });
  return { lines, labels };
}

function firstLineOf(lines: Line[], page: number): number {
  const i = lines.findIndex((l) => l.page >= page);
  return i < 0 ? lines.length : i;
}

// `from` is the heading's first line, `body` the line after it.
function findHeading(lines: Line[], cursor: number, page: number, title: string): { from: number; body: number } {
  const want = norm(title);
  const start = Math.max(cursor, firstLineOf(lines, page));
  for (let j = start; j < lines.length && lines[j].page <= page + 1; j++) {
    if (norm(lines[j].text) === want) return { from: j, body: j + 1 };
  }
  return { from: start, body: start };
}

// Chapter titles wrap ("Chapter 1. Reliable, Scalable," / "and Maintainable Applications"): match the
// opening lines of the page joined together.
function findChapterHeading(lines: Line[], cursor: number, page: number, title: string): { from: number; body: number } {
  const want = norm(title);
  const start = Math.max(cursor, firstLineOf(lines, page));
  let joined = "";
  for (let j = start; j < lines.length && lines[j].page === page && j < start + 6; j++) {
    joined = norm(`${joined} ${lines[j].text}`);
    if (joined.endsWith(want)) return { from: start, body: j + 1 };
  }
  return { from: start, body: start };
}

// Sentences, each with its pages and whether a paragraph ends after it. A blank line ends a
// paragraph; a page break does not.
function units(lines: Line[]): Unit[] {
  const out: Unit[] = [];
  let words: { w: string; page: number }[] = [];
  const flush = (paragraphEnd: boolean) => {
    if (words.length === 0) {
      if (paragraphEnd && out.length) out[out.length - 1].paragraphEnd = true;
      return;
    }
    out.push({ text: words.map((x) => x.w).join(" "), pageStart: words[0].page, pageEnd: words[words.length - 1].page, paragraphEnd });
    words = [];
  };
  for (const line of lines) {
    if (!line.text) {
      flush(true);
      continue;
    }
    for (const w of line.text.split(" ")) {
      words.push({ w, page: line.page });
      if (/[.!?]["”’)]?$/.test(w)) flush(false);
    }
  }
  flush(true);
  return out;
}

// Packs sentences into chunks of about minWords to maxWords, preferring paragraph ends. A sentence
// longer than maxWords stays whole. A short remainder joins the chunk before it.
function pack(us: Unit[], minWords: number, maxWords: number): { text: string; pageStart: number; pageEnd: number }[] {
  const chunks: { parts: string[]; words: number; pageStart: number; pageEnd: number }[] = [];
  let cur: (typeof chunks)[number] | undefined;
  for (const u of us) {
    const n = wordCount(u.text);
    if (cur && cur.words + n > maxWords && cur.words > 0) {
      chunks.push(cur);
      cur = undefined;
    }
    cur ??= { parts: [], words: 0, pageStart: u.pageStart, pageEnd: u.pageEnd };
    cur.parts.push(u.text + (u.paragraphEnd ? "\n\n" : " "));
    cur.words += n;
    cur.pageEnd = u.pageEnd;
    if (u.paragraphEnd && cur.words >= minWords) {
      chunks.push(cur);
      cur = undefined;
    }
  }
  if (cur) {
    const prev = chunks[chunks.length - 1];
    if (prev && cur.words < minWords / 2 && prev.words + cur.words <= maxWords + minWords / 2) {
      prev.parts.push(...cur.parts);
      prev.words += cur.words;
      prev.pageEnd = cur.pageEnd;
    } else chunks.push(cur);
  }
  return chunks.map((c) => ({ text: c.parts.join("").trim(), pageStart: c.pageStart, pageEnd: c.pageEnd }));
}
