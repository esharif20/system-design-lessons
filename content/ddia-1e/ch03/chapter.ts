// Chapter 3 as a scene-led lesson. lesson.md sets the order and the words; each scene block takes over
// the lesson steps it covers. Steps no scene covers (the summary) show their lesson text.
import type { ChapterOutline } from "@/src/scene/types";
import { appendLogBlock } from "./scenes/append-log";

export const ch03: ChapterOutline = {
  blocks: [appendLogBlock],
};
