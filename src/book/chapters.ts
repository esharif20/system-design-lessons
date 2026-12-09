import type { Book } from "@/src/contracts";

export const chapterSlug = (n: number) => `ch${String(n).padStart(2, "0")}`;

export type ChapterCard = { n: number; title: string; live: boolean; href?: string };

// One card per chapter in book.json. Only live chapters get a link: coming ones are not clickable.
export function chapterCards(book: Book): ChapterCard[] {
  return book.chapters.map((c) => {
    const live = c.status === "live";
    return { n: c.n, title: c.title, live, href: live ? `/books/${book.id}/${chapterSlug(c.n)}` : undefined };
  });
}
