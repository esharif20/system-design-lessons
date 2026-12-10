import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChapterList } from "@/src/book/ChapterList";
import { BookSidebar } from "@/src/book/Header";
import { bookAuthor, chapterCards } from "@/src/book/chapters";
import { loadBook } from "@/src/content";
import { bookIds, countScenarios } from "@/src/home/counts";

export function generateStaticParams() {
  return bookIds().map((book) => ({ book }));
}

async function BookContent({ params }: { params: Promise<{ book: string }> }) {
  const { book: id } = await params;
  if (!bookIds().includes(id)) notFound();
  const book = loadBook(id);
  const scenarios = countScenarios(undefined, id);
  const cards = chapterCards(book, (n) => countScenarios(undefined, id, n));
  const live = cards.filter((c) => c.live);
  const continueHref = live[0]?.href;

  return (
    <main className="flex-1 bg-[#f3f5f9]">
      <div className="mx-auto w-full max-w-(--frame) px-[clamp(16px,2.5vw,40px)] pb-12 pt-6 sm:pb-16 sm:pt-8 lg:pt-10">
        <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-12 lg:items-start">
          <div className="lg:sticky lg:top-20 lg:col-span-4 2xl:col-span-3">
            <BookSidebar
              bookId={id}
              title={book.title}
              edition={book.edition}
              author={bookAuthor(id)}
              scenarios={scenarios}
              chaptersLive={live.length}
              chapters={book.chapters.length}
              maxStars={scenarios * 3}
              continueHref={continueHref}
            />
          </div>

          <div className="min-w-0 lg:col-span-8 2xl:col-span-9">
            <ChapterList chapters={cards} />
          </div>
        </div>
      </div>
    </main>
  );
}

// params is read inside Suspense so the shell can be served instantly; the book itself is static.
export default function BookPage({ params }: { params: Promise<{ book: string }> }) {
  return (
    <Suspense fallback={<main className="flex-1 bg-[#f3f5f9]" />}>
      <BookContent params={params} />
    </Suspense>
  );
}
