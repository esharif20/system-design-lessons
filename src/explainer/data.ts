// Server-side helpers for the chapter page: its scenarios, and chapter slugs.
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { chapterDir, loadScenario } from "@/src/content";
import { publicRef } from "@/src/content/public";
import type { ScenarioCard } from "./EndCards";

const dir = (book: string, chapter: number) => path.join(process.cwd(), "content", book, chapterDir(chapter));

export function chapterScenarios(book: string, chapter: number): ScenarioCard[] {
  const sc = path.join(dir(book, chapter), "scenarios");
  if (!existsSync(sc)) return [];
  return readdirSync(sc, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => loadScenario(`${book}.${chapter}.${e.name}`))
    .map((s) => ({ id: s.id, title: s.title, kind: s.kind, timeLimitMin: s.timeLimitMin, concepts: s.concepts.map((c) => ({ term: c.term, ref: publicRef(c.ref) })), href: `/books/${book}/${chapterDir(chapter)}/${s.id.split(".")[2]}` }))
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "classic" ? -1 : 1));
}

// "ch01" and "1" both name chapter 1 (the scenario routes use the number).
export const chapterNumber = (slug: string): number | null => {
  const m = /^(?:ch)?0*(\d{1,2})$/.exec(slug);
  return m ? Number(m[1]) : null;
};
