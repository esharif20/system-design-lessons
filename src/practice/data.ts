// What the practice pages read from content/, on the server.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Pattern, Problem } from "@/src/contracts";
import { loadTerms } from "@/src/content";
import { publicRef, publicTerms, type PublicTerm } from "@/src/content/public";
import { bookIds } from "@/src/home/counts";
import { loadPatterns, loadProblem, loadProblems } from "@/src/problems/load";
import type { Summary } from "./filter";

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
    problems: loadProblems().map(({ id, title, pattern, tier, minutes }) => ({ id, title, pattern, tier, minutes })),
  };
}

// PDF page numbers never reach the browser (ADR 0008 amendment).
export const publicProblem = (p: Problem) => ({
  ...p,
  refs: p.refs.map(publicRef),
  approaches: p.approaches.map((a) => ({ ...a, refs: a.refs.map(publicRef), probes: a.probes.map((pr) => ({ ...pr, ref: pr.ref && publicRef(pr.ref) })) })),
  wrong: p.wrong.map((w) => ({ ...w, refs: w.refs.map(publicRef) })),
});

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
  // The extra page fields are gone; the type only says they are optional to the engine.
  return { problem: publicProblem(problem) as unknown as Problem, pattern, terms: [...terms.values()] };
}
