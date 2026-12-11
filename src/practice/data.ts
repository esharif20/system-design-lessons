// What the practice pages read from content/, on the server.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Pattern, Problem } from "@/src/contracts";
import { loadTerms } from "@/src/content";
import { listSlices } from "@/src/content/slices";
import { publicTerms, type PublicTerm } from "@/src/content/public";
import { bookIds } from "@/src/home/counts";
import { loadPatterns, loadProblem, loadProblems } from "@/src/problems/load";
import { sliceHref } from "@/src/slices/route";
import { sketchGraph, sketchOf } from "./cards/sketch";
import type { Summary, System } from "./filter";

export type Capstone = { href: string; title: string; chapter: number };

// The full chapter scenarios of live chapters, which the problems build up to.
export function capstones(root = path.join(process.cwd(), "content")): Capstone[] {
  const out: Capstone[] = [];
  const json = (file: string) => JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8"));
  for (const book of bookIds(root)) {
    const { chapters = [] } = json(path.join(root, book, "book.json")) as { chapters?: { n: number; status: string }[] };
    for (const { n } of chapters.filter((c) => c.status === "live")) {
      const ch = `ch${String(n).padStart(2, "0")}`;
      const dir = path.join(root, book, ch, "scenarios");
      if (!existsSync(/*turbopackIgnore: true*/ dir)) continue;
      for (const slug of readdirSync(/*turbopackIgnore: true*/ dir).sort()) {
        const file = path.join(dir, slug, "scenario.json");
        if (existsSync(/*turbopackIgnore: true*/ file)) out.push({ href: `/books/${book}/${ch}/${slug}`, title: json(file).title, chapter: n });
      }
    }
  }
  return out;
}

export function catalogue(): { patterns: Pattern[]; problems: Summary[] } {
  return {
    patterns: loadPatterns(),
    problems: loadProblems().map((p) => ({ id: p.id, title: p.title, pattern: p.pattern, tier: p.tier, minutes: p.minutes, format: p.format, approaches: p.approaches.map((a) => a.id), sketch: sketchOf(p) })),
  };
}

// The interview slices, drawn like the problems: the weakest reference, which gives away least.
export function realSystems(): System[] {
  return listSlices().map((s) => ({
    id: s.id,
    title: s.slice!.title,
    product: s.product!.title,
    href: sliceHref(s.product!.id, s.slice!.id),
    sketch: sketchGraph([...s.referenceSolutions].sort((a, b) => a.rank - b.rank)[0].graph!),
  }));
}

// PDF page numbers never reach the browser (ADR 0008 amendment). Refs sit at several depths and new
// formats add more, so every `page` key is dropped rather than each ref by name.
export const publicProblem = (p: Problem): Problem => JSON.parse(JSON.stringify(p), (key, value) => (key === "page" ? undefined : value));

export function problemPage(id: string): { problem: Problem; pattern: Pattern; terms: PublicTerm[] } | null {
  let problem: Problem;
  try {
    problem = loadProblem(id);
  } catch {
    return null;
  }
  const terms = new Map<string, PublicTerm>();
  for (const r of problem.refs) {
    try {
      for (const t of publicTerms(loadTerms(r.book, r.chapter))) terms.set(t.term, t);
    } catch {
      // A chapter not written yet has no terms to hover.
    }
  }
  const pattern = loadPatterns().find((x) => x.id === problem.pattern)!;
  return { problem: publicProblem(problem), pattern, terms: [...terms.values()] };
}
