import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { loadBook } from "@/src/content";
import { ChapterList } from "./ChapterList";
import { chapterCards } from "./chapters";
import { ch01Map } from "@/content/ddia-1e/ch01/scenes/map";
import { ch02Map } from "@/content/ddia-1e/ch02/scenes/map";

describe("book page chapters", () => {
  const book = loadBook("ddia-1e");
  // Chapter statuses are content's to change, so the cards are built with their own.
  const withLive = (live: number[]) => ({ ...book, chapters: book.chapters.map((c) => ({ ...c, status: live.includes(c.n) ? ("live" as const) : ("coming" as const) })) });
  const cards = chapterCards(withLive([1]));

  it("gives each live chapter its own preview and its own scenario count", () => {
    const two = chapterCards(withLive([1, 2]), (n) => (n === 1 ? 2 : 3));
    expect(two.slice(0, 3).map((c) => c.scenarios)).toEqual([2, 3, 0]); // coming chapters offer none
    const [one, second] = renderToStaticMarkup(<ChapterList chapters={two} />).split('href="/books/ddia-1e/ch02"');
    expect(one).toContain('data-preview="ch1"');
    expect(one).toContain(ch01Map.caption);
    expect(one).not.toContain('data-preview="ch2"');
    expect(second).toContain('data-preview="ch2"');
    expect(second).toContain(ch02Map.caption);
    expect(second).not.toContain('data-preview="ch1"');
    // The old placeholder and its caption are gone.
    expect(one + second).not.toContain("Interactive scene preview");
    expect(one).toContain('>2</span> practice scenarios');
    expect(second).toContain('>3</span> practice scenarios');
  });

  it("has all 12 chapters from book.json, chapter 1 live with one-line summaries", () => {
    expect(cards).toHaveLength(12);
    expect(cards[0]).toMatchObject({ n: 1, live: true, href: "/books/ddia-1e/ch01" });
    expect(cards.slice(1).every((c) => !c.live && c.href === undefined)).toBe(true);
    expect(cards.every((c) => c.summary.length > 10)).toBe(true);
  });

  it("renders one link only: coming chapters are not clickable", () => {
    const html = renderToStaticMarkup(<ChapterList chapters={cards} />);
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('href="/books/ddia-1e/ch01"');
    expect(html).not.toContain('role="button"');
    expect(html).toContain("Coming chapters");
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(11);
  });
});
