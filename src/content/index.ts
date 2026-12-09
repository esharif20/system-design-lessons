// Public content loaders (server side: they read content/ from disk). Pages pass the parsed data on.
import { readFileSync } from "node:fs";
import path from "node:path";
import { Book, ScenarioPublic, Terms } from "@/src/contracts";

const ROOT = path.join(process.cwd(), "content");
const readJson = (...parts: string[]) => JSON.parse(readFileSync(path.join(ROOT, ...parts), "utf8"));
export const chapterDir = (n: number) => `ch${String(n).padStart(2, "0")}`;

// "<book>.<chapter>.<slug>" -> its parts
export function parseScenarioId(id: string): { book: string; chapter: number; slug: string } {
  const m = /^([a-z0-9-]+)\.(\d+)\.([a-z0-9-]+)$/.exec(id);
  if (!m) throw new Error(`bad scenario id: ${id}`);
  return { book: m[1], chapter: Number(m[2]), slug: m[3] };
}

export const loadBook = (book: string) => Book.parse(readJson(book, "book.json"));
export const loadTerms = (book: string, chapter: number) => Terms.parse(readJson(book, chapterDir(chapter), "terms.json"));
export function loadScenario(id: string) {
  const { book, chapter, slug } = parseScenarioId(id);
  return ScenarioPublic.parse(readJson(book, chapterDir(chapter), "scenarios", slug, "scenario.json"));
}
