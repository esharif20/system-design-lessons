// Marks the first mention of each book term in our own prose, so it hovers like a term in a lesson
// without the problem's author having to bold it. Terms already bold are left as they are.
import type { Terms } from "@/src/explainer/parse";

export function linkTerms(text: string, terms: Terms): string {
  type Span = [number, number];
  const taken: Span[] = [...text.matchAll(/\*\*[^*]+\*\*/g)].map((m) => [m.index, m.index + m[0].length]);
  const free = ([a, b]: Span) => taken.every(([c, d]) => b <= c || a >= d);
  const marks: Span[] = [];
  // Longest first, and every mention of a longer term is claimed, so "replica" is never marked inside
  // "read replica".
  for (const t of [...terms].sort((a, b) => b.term.length - a.term.length)) {
    const name = t.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const spans = [...text.matchAll(new RegExp(`(?<![\\w-])${name}(?![\\w-])`, "gi"))].map((m): Span => [m.index, m.index + m[0].length]);
    const first = spans.find(free);
    if (first) marks.push(first);
    taken.push(...spans);
  }
  return marks.sort((a, b) => b[0] - a[0]).reduce((out, [a, b]) => `${out.slice(0, a)}**${out.slice(a, b)}**${out.slice(b)}`, text);
}
