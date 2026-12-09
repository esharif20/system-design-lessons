import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadBook } from "@/src/content";
import { bookIds } from "@/src/home/counts";
import { chapterNumber, chapterScenarios, loadExplainer } from "@/src/explainer/data";
import { Explainer } from "@/src/explainer/Explainer";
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
  const { explainer, diagrams, terms } = loadExplainer(book, n);
  // The scene-led lesson is the chapter page (GH-27). ?view=classic keeps the previous explainer
  // reachable until every section is ported; ?scene=fanout is the GH-24 prototype's old address.
  const lesson = loadLesson(book, n);
  if (lesson && CHAPTERS[`${book}/${n}`] && search.view !== "classic") {
    const step = typeof search.step === "string" ? search.step : search.scene === "fanout" ? "fanout-load" : undefined;
    return (
      <ChapterLesson
        chapter={`${book}/${n}`}
        sections={lesson}
        terms={terms}
        title={`Chapter ${n}: ${loadBook(book).chapters.find((c) => c.n === n)!.title}`}
        classicHref={`/books/${book}/${chapter}?view=classic`}
        startAt={step}
      />
    );
  }
  return <Explainer explainer={explainer} diagrams={diagrams} terms={terms} scenarios={chapterScenarios(book, n)} />;
}

// params is read inside Suspense so the shell can be served instantly.
export default function ChapterPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return (
    <Suspense fallback={<main className="flex-1" />}>
      <main className="flex-1"><ChapterContent params={params} searchParams={searchParams} /></main>
    </Suspense>
  );
}
