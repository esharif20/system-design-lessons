// Scene-led chapters, keyed "<book>/<n>". Imported on the client: outlines hold metric functions,
// which cannot cross from a server component.
import { ch01 } from "@/content/ddia-1e/ch01/chapter";
import { ch02 } from "@/content/ddia-1e/ch02/chapter";
import { ch03 } from "@/content/ddia-1e/ch03/chapter";
import type { ChapterOutline } from "./types";

export const CHAPTERS: Record<string, ChapterOutline> = { "ddia-1e/1": ch01, "ddia-1e/2": ch02, "ddia-1e/3": ch03 };
