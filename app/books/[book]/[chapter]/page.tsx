import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadBook } from "@/src/content";
import { bookIds } from "@/src/home/counts";
import { chapterNumber, chapterScenarios, loadExplainer } from "@/src/explainer/data";
import { Explainer } from "@/src/explainer/Explainer";
import { SceneLesson } from "@/src/scene/SceneLesson";
import { fanout } from "@/content/ddia-1e/ch01/scenes/fanout";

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
  // Prototype behind a flag (GH-24): the scene kit's fan-out scene beside the current explainer.
  if (search.scene === "fanout" && book === "ddia-1e" && n === 1) {
    const lp = diagrams["load-parameters"];
    const base = { readsPerSecond: lp.operations[0].perSecond, postsPerSecond: lp.fanout.postsPerSecond, averageFollowers: lp.fanout.averageFollowers };
    return <SceneLesson scene={fanout} base={base} chapterHref={`/books/${book}/${chapter}`} chapterTitle={`Chapter ${n}: ${loadBook(book).chapters.find((c) => c.n === n)!.title}`} />;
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
