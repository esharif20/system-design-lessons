// Live counts for the proof line and the shelf, read from content/ on the server.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import type { Book } from "@/src/contracts";
import { chapterDir, loadBook } from "@/src/content";

// `dir` lets tests point elsewhere, so the build cannot tell these paths stay in content/ and would
// trace the whole project. next.config.ts already ships content/ (outputFileTracingIncludes), so the
// fs calls below are left out of tracing.
const root = (dir?: string) => dir ?? path.join(process.cwd(), "content");

export function bookIds(dir?: string): string[] {
  const r = root(dir);
  return readdirSync(/*turbopackIgnore: true*/ r, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ r, d.name, "book.json")))
    .map((d) => d.name)
    .sort();
}

// Folders of the chapters a learner can open. A chapter's scenarios are written before it goes
// live, and must not be counted (or offered as stars to earn) until then.
function liveChapterDirs(r: string, book: string): Set<string> {
  const { chapters = [] } = JSON.parse(readFileSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ r, book, "book.json"), "utf8")) as { chapters?: { n: number; status: string }[] };
  return new Set(chapters.filter((c) => c.status === "live").map((c) => chapterDir(c.n)));
}

// Scenarios in live chapters: content/<book>/chNN/scenarios/<slug>/scenario.json
export function countScenarios(dir?: string, only?: string, chapter?: number): number {
  const r = root(dir);
  let n = 0;
  for (const b of only ? [only] : bookIds(r)) {
    const live = liveChapterDirs(r, b);
    for (const ch of readdirSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ r, b), { withFileTypes: true })) {
      const sc = path.join(/*turbopackIgnore: true*/ r, b, ch.name, "scenarios");
      if (ch.isDirectory() && live.has(ch.name) && (chapter === undefined || ch.name === chapterDir(chapter)) && existsSync(/*turbopackIgnore: true*/ sc)) {
        n += readdirSync(/*turbopackIgnore: true*/ sc, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ sc, d.name, "scenario.json"))).length;
      }
    }
  }
  return n;
}

export type HomeCounts = { books: number; liveChapters: number; scenarios: number };

export function homeCounts(dir?: string): HomeCounts {
  const books = bookIds(dir).map((id) => loadBook(id) as Book);
  return {
    books: books.length,
    liveChapters: books.reduce((t, b) => t + b.chapters.filter((c) => c.status === "live").length, 0),
    scenarios: countScenarios(dir),
  };
}

export type ShelfBook = { id: string; title: string; edition: string; live: number; total: number; scenarios: number; href?: string; author: string };

// Books on the shelf: those with content/, then the ones still to come.
export function shelf(dir?: string): ShelfBook[] {
  const live = bookIds(dir).map((id) => {
    const b = loadBook(id);
    return {
      id,
      title: b.title,
      edition: b.edition,
      author: "Martin Kleppmann",
      live: b.chapters.filter((c) => c.status === "live").length,
      total: b.chapters.length,
      scenarios: countScenarios(dir, id),
      href: `/books/${id}`,
    };
  });
  const coming: ShelfBook = { id: "ai-engineering", title: "AI Engineering", edition: "1st edition", author: "Chip Huyen", live: 0, total: 10, scenarios: 0 };
  return [...live, coming];
}
