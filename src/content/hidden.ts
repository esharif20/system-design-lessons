// Server-only: fact sheets, estimate bands and rubrics never reach the browser.
import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ScenarioHidden } from "@/src/contracts";
import { chapterDir, parseScenarioId } from "./index";

export function loadHidden(id: string) {
  const { book, chapter, slug } = parseScenarioId(id);
  const file = path.join(process.cwd(), "content", book, chapterDir(chapter), "scenarios", slug, "hidden.json");
  return ScenarioHidden.parse(JSON.parse(readFileSync(file, "utf8")));
}
