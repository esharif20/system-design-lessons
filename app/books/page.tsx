// /books: the shelf on its own page, so the path above /books/<book> leads somewhere.
import type { Metadata } from "next";
import "@/src/home/home.css";
import { chapterCards } from "@/src/book/chapters";
import { loadBook } from "@/src/content";
import { shelf } from "@/src/home/counts";
import { Shelf, type ChapterRow } from "@/src/home/Shelf";

export const metadata: Metadata = { title: "Books" };

export default function BooksPage() {
  const books = shelf();
  const chapters: Record<string, ChapterRow[]> = {};
  for (const b of books) if (b.href) chapters[b.id] = chapterCards(loadBook(b.id)).map(({ n, title, summary, live, href }) => ({ n, title, summary, live, href }));
  return (
    <main className="home">
      <section className="home-frame home-band">
        <h1 className="t-h1">Books</h1>
        <p className="t-ui mt-3 max-w-[40rem] text-muted">Each book becomes lessons, scenarios to design against a simulator, and practice problems.</p>
        <div className="mt-8"><Shelf books={books} chapters={chapters} /></div>
      </section>
    </main>
  );
}
