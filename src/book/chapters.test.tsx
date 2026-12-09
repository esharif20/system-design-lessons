import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { loadBook } from "@/src/content";
import { ChapterBento } from "./ChapterBento";
import { chapterCards } from "./chapters";

describe("book page chapters", () => {
  const cards = chapterCards(loadBook("ddia-1e"));

  it("has all 12 chapters from book.json, chapter 1 live", () => {
    expect(cards).toHaveLength(12);
    expect(cards[0]).toMatchObject({ n: 1, live: true, href: "/books/ddia-1e/ch01" });
    expect(cards.slice(1).every((c) => !c.live && c.href === undefined)).toBe(true);
  });

  it("renders one link only: coming chapters are not clickable", () => {
    const html = renderToStaticMarkup(<ChapterBento chapters={cards} />);
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('href="/books/ddia-1e/ch01"');
    expect(html).not.toContain('role="button"');
    expect(html.match(/Coming/g)).toHaveLength(11);
  });
});
