import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadBook, loadTerms } from "@/src/content";
import { publicTerms } from "@/src/content/public";
import { bookIds } from "@/src/home/counts";
import { chapterNumber, chapterScenarios, chapterTries } from "@/src/explainer/data";
import { ChapterLesson } from "@/src/scene/ChapterLesson";
import { CHAPTERS } from "@/src/scene/chapters";
import { loadLesson } from "@/src/scene/load";

type Params = Promise<{ book: string; chapter: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

export function generateStaticParams() {
  return bookIds().flatMap((book) =>
    loadBook(book).chapters.filter((c) => c.status === "live").map((c) => ({ book, chapter: `ch${String(c.n).padStart(2, "0")}` })),
  );
}

async function ChapterContent({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ book, chapter }, search] = await Promise.all([params, searchParams]);
  const n = chapterNumber(chapter);
  if (!bookIds().includes(book) || n === null || loadBook(book).chapters.find((c) => c.n === n)?.status !== "live") notFound();
  // A live chapter is a scene-led lesson: lesson.md for the words, an outline of scenes for the stage.
  const lesson = loadLesson(book, n);
  if (!lesson || !CHAPTERS[`${book}/${n}`]) notFound();
  // ?scene=fanout was the GH-24 prototype's address; it still lands on the fan-out scene.
  const step = typeof search.step === "string" ? search.step : search.scene === "fanout" ? "fanout-load" : undefined;
  return (
    <ChapterLesson
      chapter={`${book}/${n}`}
      sections={lesson}
      terms={publicTerms(loadTerms(book, n))}
      title={`Chapter ${n}: ${loadBook(book).chapters.find((c) => c.n === n)!.title}`}
      scenarios={chapterScenarios(book, n)}
      tries={chapterTries(book, n)}
      startAt={step}
    />
  );
}

// params is read inside Suspense so the shell can be served instantly.
export default function ChapterPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return (
    <Suspense fallback={<main className="flex-1" />}>
      <main className="flex-1"><ChapterContent params={params} searchParams={searchParams} /></main>
    </Suspense>
  );
}
