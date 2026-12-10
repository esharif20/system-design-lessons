// Chapter 2 as a scene-led lesson. lesson.md sets the order and the words; each scene block (lane j)
// takes over the lesson steps it covers. Steps no scene covers show their lesson text.
import type { ChapterOutline } from "@/src/scene/types";
import { layersBlock } from "./scenes/layers";

export const ch02: ChapterOutline = {
  blocks: [layersBlock],
};
