// Server-only: fact sheets, estimate bands and rubrics never reach the browser.
import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ScenarioHidden } from "@/src/contracts";
import { textInPounds } from "@/src/contracts/money";
import { splitVariant, variantHidden } from "@/src/scenario/variants";
import { chapterDir, parseScenarioId } from "./index";
import { isSliceId, sliceAuthoredHidden } from "./slices";

export function loadHidden(id: string) {
  if (isSliceId(id)) return textInPounds(ScenarioHidden.parse(variantHidden(id, sliceAuthoredHidden(splitVariant(id).base))));
  const { book, chapter, slug } = parseScenarioId(splitVariant(id).base);
  const file = path.join(process.cwd(), "content", book, chapterDir(chapter), "scenarios", slug, "hidden.json");
  return textInPounds(ScenarioHidden.parse(variantHidden(id, ScenarioHidden.parse(JSON.parse(readFileSync(file, "utf8"))))));
}
