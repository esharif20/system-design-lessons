import { notFound } from "next/navigation";
import { Suspense } from "react";
import { loadBook } from "@/src/content";
import { bookIds } from "@/src/home/counts";
import { chapterNumber, chapterScenarios, loadExplainer } from "@/src/explainer/data";
import { Explainer } from "@/src/explainer/Explainer";

export function generateStaticParams() {
  return bookIds().flatMap((book) =>
    loadBook(book).chapters.filter((c) => c.status === "live").map((c) => ({ book, chapter: `ch${String(c.n).padStart(2, "0")}` })),
  );
}

async function ChapterContent({ params }: { params: Promise<{ book: string; chapter: string }> }) {
  const { book, chapter } = await params;
  const n = chapterNumber(chapter);
  if (!bookIds().includes(book) || n === null || loadBook(book).chapters.find((c) => c.n === n)?.status !== "live") notFound();
  const { explainer, diagrams, terms } = loadExplainer(book, n);
  return <Explainer explainer={explainer} diagrams={diagrams} terms={terms} scenarios={chapterScenarios(book, n)} />;
}

// params is read inside Suspense so the shell can be served instantly.
export default function ChapterPage({ params }: { params: Promise<{ book: string; chapter: string }> }) {
  return (
    <Suspense fallback={<main className="flex-1" />}>
      <main className="flex-1"><ChapterContent params={params} /></main>
    </Suspense>
  );
}
