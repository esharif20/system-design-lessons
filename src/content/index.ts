// Public content loaders (server side: they read content/ from disk). Pages pass the parsed data on.
import { textInPounds } from "@/src/contracts/money";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Book, ScenarioPublic, Terms } from "@/src/contracts";
import { splitVariant, variantPublic } from "@/src/scenario/variants";
import { isSliceId, sliceAuthored } from "./slices";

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
// `id` may name a seeded variant, "<id>@<seed>" (GH-89); the variant is derived from the authored file.
// Amounts in the text come out in pounds, after the variant has put its own dollars in.
// A slice id ("slice.<product>.<slice>.<level>", GH-93) reads content/slices/ instead.
export function loadScenario(id: string) {
  if (isSliceId(id)) return textInPounds(ScenarioPublic.parse(variantPublic(id, sliceAuthored(splitVariant(id).base))));
  const { book, chapter, slug } = parseScenarioId(splitVariant(id).base);
  return textInPounds(ScenarioPublic.parse(variantPublic(id, ScenarioPublic.parse(readJson(book, chapterDir(chapter), "scenarios", slug, "scenario.json")))));
}
