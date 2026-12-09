import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { loadBook } from "@/src/content";
import { ChapterList } from "./ChapterList";
import { chapterCards } from "./chapters";

describe("book page chapters", () => {
  const cards = chapterCards(loadBook("ddia-1e"));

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
