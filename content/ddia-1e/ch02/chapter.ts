// Chapter 2 as a scene-led lesson. lesson.md sets the order and the words; each scene block (lane j)
// takes over the lesson steps it covers. Steps no scene covers show their lesson text.
import type { ChapterOutline } from "@/src/scene/types";
import { declarativeBlock } from "./scenes/declarative";
import { graphBlock } from "./scenes/graph";
import { graphsqlBlock } from "./scenes/graphsql";
import { historyBlock } from "./scenes/history";
import { layersBlock } from "./scenes/layers";
import { normaliseBlock } from "./scenes/normalise";
import { resumeBlock } from "./scenes/resume";
import { schemaBlock } from "./scenes/schema";
import { triplesBlock } from "./scenes/triples";

export const ch02: ChapterOutline = {
  blocks: [layersBlock, historyBlock, resumeBlock, normaliseBlock, schemaBlock, declarativeBlock, graphBlock, graphsqlBlock, triplesBlock],
};
