import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChapterBento } from "@/src/book/ChapterBento";
import { BookTitle, StatsStrip } from "@/src/book/Header";
import { chapterCards } from "@/src/book/chapters";
import { loadBook } from "@/src/content";
import { bookIds, countScenarios } from "@/src/home/counts";
import DotGrid from "@/src/ui/bits/DotGrid";

export function generateStaticParams() {
  return bookIds().map((book) => ({ book }));
}

async function BookContent({ params }: { params: Promise<{ book: string }> }) {
  const { book: id } = await params;
  if (!bookIds().includes(id)) notFound();
  const book = loadBook(id);
  const scenarios = countScenarios(undefined, id);
  const live = book.chapters.filter((c) => c.status === "live").length;
  return (
    <main className="relative flex-1 overflow-hidden">
      {/* Cursor-reactive dots, on this page only. Kept faint so the text stays first. */}
      <div className="pointer-events-none absolute inset-0 opacity-60" aria-hidden="true">
        <DotGrid baseColor="#d4dce8" activeColor="#004add" dotSize={4} gap={26} />
      </div>
      <div className="relative mx-auto max-w-5xl px-4 pb-8 pt-16">
        <p className="num mb-2 text-sm text-muted">{book.edition}</p>
        <BookTitle title={book.title} />
        <div className="mt-8">
          <StatsStrip bookId={id} scenarios={scenarios} chaptersLive={live} chapters={book.chapters.length} maxStars={scenarios * 3} />
        </div>
        <h2 className="mb-4 mt-12 text-2xl">Chapters</h2>
        <ChapterBento chapters={chapterCards(book)} />
      </div>
    </main>
  );
}

// params is read inside Suspense so the shell can be served instantly; the book itself is static.
export default function BookPage({ params }: { params: Promise<{ book: string }> }) {
  return (
    <Suspense fallback={<main className="flex-1" />}>
      <BookContent params={params} />
    </Suspense>
  );
}
