// Server-side: the chapter's lesson script, parsed. Absent for chapters without one.
import "server-only";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { chapterDir } from "@/src/content";
import { parseLesson, type LessonSection } from "./lesson";

export function loadLesson(book: string, chapter: number): LessonSection[] | null {
  const file = path.join(process.cwd(), "content", book, chapterDir(chapter), "lesson.md");
  return existsSync(file) ? parseLesson(readFileSync(file, "utf8")) : null;
}
