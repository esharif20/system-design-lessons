// Server-side loaders for the explainer page: prose, diagram data, terms and the chapter's scenarios.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { chapterDir, loadScenario, loadTerms } from "@/src/content";
import { parseExplainer } from "./parse";
import type { ScenarioCard } from "./EndCards";

export type DiagramData = {
  "load-parameters": { operations: { name: string; perSecond: number }[]; fanout: { averageFollowers: number; postsPerSecond: number; cacheWritesPerSecond: number; largestAudience: number } };
  percentiles: { responseTimesMs: number[]; p50: number; p95: number; p99: number };
  fanout: { slowShare: number; calls: number[]; chanceAtLeastOneSlow: number[] };
};

const dir = (book: string, chapter: number) => path.join(process.cwd(), "content", book, chapterDir(chapter));

export function loadExplainer(book: string, chapter: number) {
  const d = dir(book, chapter);
  return {
    explainer: parseExplainer(readFileSync(path.join(d, "explainer.mdx"), "utf8")),
    diagrams: JSON.parse(readFileSync(path.join(d, "diagrams.json"), "utf8")) as DiagramData,
    terms: loadTerms(book, chapter),
  };
}

export function chapterScenarios(book: string, chapter: number): ScenarioCard[] {
  const sc = path.join(dir(book, chapter), "scenarios");
  if (!existsSync(sc)) return [];
  return readdirSync(sc, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => loadScenario(`${book}.${chapter}.${e.name}`))
    .map((s) => ({ id: s.id, title: s.title, kind: s.kind, timeLimitMin: s.timeLimitMin, href: `/books/${book}/${chapterDir(chapter)}/${s.id.split(".")[2]}` }))
    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "classic" ? -1 : 1));
}

// "ch01" and "1" both name chapter 1 (the scenario routes use the number).
export const chapterNumber = (slug: string): number | null => {
  const m = /^(?:ch)?0*(\d{1,2})$/.exec(slug);
  return m ? Number(m[1]) : null;
};
