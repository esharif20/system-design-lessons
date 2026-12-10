// Server-side helpers for the chapter page: its scenarios, and chapter slugs.
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { chapterDir, loadScenario } from "@/src/content";
import { publicRef } from "@/src/content/public";
import { catalogue } from "@/src/practice/data";
import { loadProblems } from "@/src/problems/load";
import { chapterItems } from "@/src/scene/chapter";
import { CHAPTERS } from "@/src/scene/chapters";
import { loadLesson } from "@/src/scene/load";
import type { ScenarioCard } from "./EndCards";
import { placements, tries, type Try } from "./links";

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

// Only problems the practice page can open.
function playableProblems() {
  const ids = new Set(catalogue().problems.map((p) => p.id));
  return loadProblems().filter((p) => ids.has(p.id));
}

export function chapterTries(book: string, chapter: number): Record<string, Try[]> {
  const sections = loadLesson(book, chapter);
  return sections ? tries({ book, n: chapter }, sections, playableProblems()) : {};
}

export type Lesson = { chapter: number; stepId: string; title: string; href: string };

// Where a pattern is taught, in reading order: the steps its problems are placed on. Lives here, not
// in links.ts, because it reads content/ from disk and links.ts is part of the browser bundle.
export function lessonsFor(patternId: string): Lesson[] {
  const problems = playableProblems().filter((p) => p.pattern === patternId);
  return Object.entries(CHAPTERS).flatMap(([key, outline]) => {
    const [book, n] = key.split("/");
    const chapter = Number(n);
    const sections = loadLesson(book, chapter) ?? [];
    const taught = new Set(problems.flatMap((p) => placements({ book, n: chapter }, sections, p)));
    const items = chapterItems(sections, outline.blocks);
    return sections.flatMap((s) => s.steps).filter((s) => taught.has(s.id)).flatMap((s) => {
      const item = items.find((x) => x.lesson.id === s.id);
      return item ? [{ chapter, stepId: s.id, title: s.title, href: `/books/${book}/${chapterDir(chapter)}?step=${encodeURIComponent(item.key)}` }] : [];
    });
  });
}

// "ch01" and "1" both name chapter 1 (the scenario routes use the number).
export const chapterNumber = (slug: string): number | null => {
  const m = /^(?:ch)?0*(\d{1,2})$/.exec(slug);
  return m ? Number(m[1]) : null;
};
