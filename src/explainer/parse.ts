// Book terms in our prose: **bold** spans matched to terms.json, and how a term's page is cited.
import type { PublicTerm } from "@/src/content/public";
// The browser's view of terms.json: no PDF page (src/content/public.ts). Full entries still fit.
export type Terms = PublicTerm[];

export type Segment = { kind: "text"; text: string } | { kind: "term"; text: string; term: Terms[number] | null };

const stem = (w: string) => w.slice(0, 4);
// Hyphenated words are compared part by part: as one word, "many-to-one" and "many-to-many" share a stem.
const words = (s: string) => s.toLowerCase().split(/[\s-]+/);
// "scale up" in the prose is the term "scaling up": same word count, each word shares a 4-letter stem.
// A term written exactly wins over any stem match, whatever its place in terms.json.
export function findTerm(text: string, terms: Terms): Terms[number] | null {
  const exact = terms.find((t) => t.term.toLowerCase() === text.toLowerCase());
  if (exact) return exact;
  const a = words(text);
  for (const t of terms) {
    const b = words(t.term);
    if (a.length === b.length && a.every((w, i) => w === b[i] || (w.length > 3 && b[i].length > 3 && stem(w) === stem(b[i])))) return t;
  }
  return null;
}

// Splits a paragraph at **bold** spans; each bold span is a term, with its entry when one matches.
export function segments(text: string, terms: Terms): Segment[] {
  const out: Segment[] = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ kind: "text", text: text.slice(last, m.index) });
    out.push({ kind: "term", text: m[1], term: findTerm(m[1], terms) });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

// "ddia-1e" -> "DDIA 1e"
export const bookShort = (id: string) => id.split("-").map((p, i) => (i === 0 ? p.toUpperCase() : p)).join(" ");
// Cited by chapter and section only (ADR 0008 amendment, 9 Dec 2026): ref.page is a PDF index, which a
// reader holding the printed book cannot find, so it stays in the data and is never rendered.
export const citation = (ref: Terms[number]["ref"]) => `${bookShort(ref.book)}, ch. ${ref.chapter}, ${ref.section}`;
