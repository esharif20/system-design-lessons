// Splits a book into section-sized chunks. Input is the text of each PDF page (pdftotext -layout)
// and the PDF's outline; output keeps the PDF page range of every chunk. Pure: no file or model.
import type { Chunk } from "./types";

export type OutlineItem = { title: string; page: number; depth: number }; // page is 1-based, a PDF page
export type BookSource = { pages: string[]; outline: OutlineItem[] };
export type ChunkOpts = { minWords?: number; maxWords?: number; onMissingHeading?: (title: string, page: number) => void };

// A numbered outline entry ("1. Reliable, Scalable, ...") is a chapter; the preface, parts, glossary
// and index are not indexed.
const CHAPTER = /^(\d+)\.\s+(.+)$/;
// The end matter of each chapter: notes and the reference list are not the book's prose.
const END_MATTER = new Set(["footnotes", "references"]);
// A page's last line when it is only a number. Taken as a printed page label only when the pages
// either side end in the numbers before and after it: a lone "1000" or "2014" is text. Roman
// numerals are not read at all ("civil", "mid" and "I" are words). Calibre PDFs have no labels.
const PAGE_NUMBER = /^\d{1,4}$/;
// Headings wrap over at most this many lines.
const HEADING_LINES = 3;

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
      if (!at.found) opts.onMissingHeading?.(s.title, s.page);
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

// Every line of the book with its page, printed page numbers removed (and kept by page).
function pageLines(pages: string[]): { lines: Line[]; labels: Map<number, string> } {
  const texts = pages.map((raw) => raw.split("\n").map((l) => l.replace(/\s+/g, " ").trim()));
  const lastLine = texts.map((t) => {
    let i = t.length - 1;
    while (i >= 0 && !t[i]) i--;
    return i;
  });
  const numberOn = (idx: number) => {
    const t = texts[idx]?.[lastLine[idx]];
    return t !== undefined && PAGE_NUMBER.test(t) ? Number(t) : undefined;
  };
  // Decide every label before removing any, so each page sees its neighbours' last lines.
  const labels = new Map<number, string>();
  texts.forEach((_, idx) => {
    const n = numberOn(idx);
    const prev = numberOn(idx - 1);
    const next = numberOn(idx + 1);
    if (n !== undefined && (prev === n - 1 || next === n + 1) && (prev === undefined || prev === n - 1) && (next === undefined || next === n + 1)) labels.set(idx + 1, String(n));
  });
  const lines: Line[] = [];
  texts.forEach((pageText, idx) => {
    if (labels.has(idx + 1)) pageText[lastLine[idx]] = "";
    for (const text of pageText) lines.push({ page: idx + 1, text });
  });
  return { lines, labels };
}

function firstLineOf(lines: Line[], page: number): number {
  const i = lines.findIndex((l) => l.page >= page);
  return i < 0 ? lines.length : i;
}

// `from` is the heading's first line, `body` the line after it. A heading may wrap over up to
// HEADING_LINES lines. Not found: it starts at its page when that page starts after the previous
// heading; else at the next page, so the previous section keeps the text it plainly has.
function findHeading(lines: Line[], cursor: number, page: number, title: string): { from: number; body: number; found: boolean } {
  const want = norm(title);
  const start = Math.max(cursor, firstLineOf(lines, page));
  for (let j = start; j < lines.length && lines[j].page <= page + 1; j++) {
    let joined = "";
    for (let n = 0; n < HEADING_LINES && j + n < lines.length && lines[j + n].text; n++) {
      joined = norm(`${joined} ${lines[j + n].text}`);
      if (joined === want) return { from: j, body: j + n + 1, found: true };
      if (!want.startsWith(joined)) break;
    }
  }
  const pageStart = firstLineOf(lines, page);
  const from = pageStart > cursor ? pageStart : firstLineOf(lines, page + 1);
  return { from, body: from, found: false };
}

// Chapter titles wrap ("Chapter 1. Reliable, Scalable," / "and Maintainable Applications"): match the
// opening lines of the page joined together.
function findChapterHeading(lines: Line[], cursor: number, page: number, title: string): { from: number; body: number; found: boolean } {
  const want = norm(title);
  const start = Math.max(cursor, firstLineOf(lines, page));
  let joined = "";
  for (let j = start; j < lines.length && lines[j].page === page && j < start + 6; j++) {
    joined = norm(`${joined} ${lines[j].text}`);
    if (joined.endsWith(want)) return { from: start, body: j + 1, found: true };
  }
  return { from: start, body: start, found: false };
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
