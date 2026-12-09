// Splits a book into section-sized chunks. Input is the text of each PDF page (pdftotext -layout)
// and the PDF's outline; output keeps the PDF page range of every chunk. Pure: no file or model.
import type { Chunk } from "./types";

export type OutlineItem = { title: string; page: number; depth: number }; // page is 1-based, a PDF page
export type BookSource = { pages: string[]; outline: OutlineItem[] };
export type ChunkOpts = {
  minWords?: number;
  maxWords?: number;
  onMissingHeading?: (title: string, page: number) => void;
  onUnplacedFootnote?: (chapter: number, marker: string) => void;
};

// A numbered outline entry ("1. Reliable, Scalable, ...") is a chapter; the preface, parts, glossary
// and index are not indexed.
const CHAPTER = /^(\d+)\.\s+(.+)$/;
// The end matter of each chapter. The reference list is not indexed. Footnotes are the book's own
// words, so each one joins the chunk holding its marker: a claim taken from a footnote is then
// checked against the section it belongs to (GH-40).
const END_MATTER = new Set(["footnotes", "references"]);
const FOOTNOTES = "footnotes";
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
    const chapterEnd = next ? findHeading(lines, cursor, next.page, next.title).from : lines.length;
    let stop = chapterEnd;
    const endMatter = lines.findIndex((l, j) => j >= starts[0].from && j < stop && END_MATTER.has(norm(l.text)));
    if (endMatter >= 0) stop = endMatter;

    const chapterChunks: Omit<Chunk, "context">[] = [];
    let seq = 0;
    sections.forEach((s, k) => {
      const from = Math.min(starts[k].body, stop);
      const to = Math.min(k + 1 < starts.length ? starts[k + 1].from : stop, stop);
      const section = k === 0 ? m[2].trim() : s.title.trim();
      for (const piece of pack(units(lines.slice(from, to)), minWords, maxWords)) {
        const label = labels.get(piece.pageStart);
        chapterChunks.push({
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
    if (endMatter >= 0 && norm(lines[endMatter].text) === FOOTNOTES) {
      const refs = lines.findIndex((l, j) => j > endMatter && j < chapterEnd && norm(l.text) === "references");
      const block = lines.slice(endMatter + 1, refs >= 0 ? refs : chapterEnd);
      placeFootnotes(chapterChunks, footnotes(block), (marker) => opts.onUnplacedFootnote?.(chapter, marker));
    }
    out.push(...chapterChunks);
  });
  return out;
}

// Footnote markers are lowercase roman numerals, numbered from i in each chapter.
const ROMAN: [number, string][] = [[10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
export function roman(n: number): string {
  let out = "";
  for (const [v, r] of ROMAN) while (n >= v) { out += r; n -= v; }
  return out;
}

// The chapter's footnotes block, as marker and text. A footnote starts on a line opening with the
// next marker in sequence ("iv Foreign key constraints..."); counting in order means a line that
// happens to open with "i" or "v" inside a footnote is not taken for a new one.
export function footnotes(block: Line[]): { marker: string; text: string }[] {
  const out: { marker: string; text: string }[] = [];
  for (const line of block) {
    if (!line.text) continue;
    const want = roman(out.length + 1);
    if (line.text.startsWith(`${want} `)) out.push({ marker: want, text: line.text.slice(want.length + 1) });
    else if (out.length) out[out.length - 1].text += ` ${line.text}`;
  }
  return out;
}

// In the prose a marker is glued to the end of a word or its punctuation: "mismatch.i", "Hadoop.viii",
// "fan-outii—each", "Linuxv". A word's trailing run of i, v and x letters holds the longest of the
// chapter's markers it ends with, so "tables.iv" is note iv, not v, and "Linuxv" is v when the chapter
// has no note xv. Glued to punctuation is the usual form and is tried first; glued to a letter is the
// fallback, since a word such as "wiki" also ends in a letter and "i". Markers come in order, so
// each search starts at the chunk of the one before. The chunk keeps its pages: the citation is to
// the section, and the marker sits on those pages.
const TRAILING_RUN = /(^|[^ivx\s])([ivx]+)(?=[\s—–]|$)/g;
function markersIn(text: string, all: Set<string>): { marker: string; afterLetter: boolean }[] {
  const out: { marker: string; afterLetter: boolean }[] = [];
  for (const m of text.matchAll(TRAILING_RUN)) {
    if (!m[1]) continue; // a word that is only i, v and x letters, such as "vi" or "xiv", is not a marker
    for (let k = 0; k < m[2].length; k++) {
      if (!all.has(m[2].slice(k))) continue;
      // The run's letters before the marker belong to the word: "Linux" + "v".
      out.push({ marker: m[2].slice(k), afterLetter: k > 0 || /\p{L}/u.test(m[1]) });
      break;
    }
  }
  return out;
}
function placeFootnotes(chunks: Omit<Chunk, "context">[], notes: { marker: string; text: string }[], unplaced: (marker: string) => void) {
  const all = new Set(notes.map((n) => n.marker));
  const found = chunks.map((c) => markersIn(c.text, all));
  let from = 0;
  for (const n of notes) {
    const find = (afterLetter: boolean) => found.findIndex((ms, i) => i >= from && ms.some((m) => m.marker === n.marker && m.afterLetter === afterLetter));
    let at = find(false);
    if (at < 0) at = find(true);
    if (at < 0) { unplaced(n.marker); continue; }
    chunks[at].text += `\n\nFootnote ${n.marker}: ${n.text}`;
    from = at;
  }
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
