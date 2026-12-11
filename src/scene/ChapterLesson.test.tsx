// @vitest-environment jsdom
// The chapter page's behaviour (moved from the retired explainer's tests): every step renders, keys
// and the tree move between steps, a focused slider keeps its arrow keys, book terms carry their
// citation, and the chapter ends with its practice scenarios.
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ch01 } from "@/content/ddia-1e/ch01/chapter";
import { loadTerms } from "@/src/content";
import { chapterScenarios } from "@/src/explainer/data";
import { chapterItems } from "./chapter";
import { ChapterLesson, Rich } from "./ChapterLesson";
import { parseLesson } from "./lesson";

vi.mock("next/link", () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }));

beforeAll(() => {
  const Observer = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
  Object.assign(globalThis, { IntersectionObserver: Observer, ResizeObserver: Observer });
  // Reduced motion and a desktop width: no animation, every pane side by side.
  window.matchMedia = ((q: string) => ({ matches: !q.includes("max-width"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
});
afterEach(cleanup);

const sections = parseLesson(readFileSync("content/ddia-1e/ch01/lesson.md", "utf8"));
const terms = loadTerms("ddia-1e", 1);
const scenarios = chapterScenarios("ddia-1e", 1);
const items = chapterItems(sections, ch01.blocks);
const mount = (startAt?: string) =>
  render(<ChapterLesson chapter="ddia-1e/1" sections={sections} terms={terms} title="Chapter 1" scenarios={scenarios} startAt={startAt} />);
// At most six steps per test, within one section (Scalability has twenty).
const batches = sections.flatMap((sec, si) => {
  const own = items.filter((x) => x.section === si);
  return Array.from({ length: Math.ceil(own.length / 6) }, (_, b) => {
    const steps = own.slice(b * 6, b * 6 + 6);
    return { name: `${sec.title} steps ${b * 6 + 1}-${b * 6 + steps.length}`, steps };
  });
});
const current = () => document.querySelector(".scn-step-title")!.textContent;

// The first render pays for compiling React, the scene kit and label layout: 36 s with three suites
// on one machine, past the 30 s test timeout. One throwaway mount here, under its own timeout, so the
// tests below only time their own steps.
beforeAll(() => {
  mount(items[0].key).unmount();
}, 180_000);

describe("chapter 1 page", () => {
  // Batches of steps: no single test nears the timeout
  // when the whole suite shares the machine.
  it.each(batches)("renders $name with a scene or chart and the book's example", ({ steps }) => {
    for (const it of steps) {
      const { container, unmount } = mount(it.key);
      expect(container.querySelector(".scn-stagebox svg"), it.key).toBeTruthy();
      expect(container.querySelector(".scn-pending"), it.key).toBeNull();
      expect(container.querySelector(".scn-book")!.textContent, it.key).toContain(it.lesson.ref.replace(/\.$/, ""));
      unmount();
    }
    // Six full renders are real work, not waiting: about 45 s with three suites on one machine, so the
    // batches get their own timeout and only a hang fails them.
  }, 120_000);

  it("arrow keys and the tree move between steps", () => {
    mount();
    const first = current();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(current()).not.toBe(first);
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(current()).toBe(first);
    fireEvent.click(screen.getByRole("button", { name: /Book example: Twitter's home timelines/ }));
    expect(current()).toBe("Twitter's load: two operations, very different volumes");
  });

  it("leaves arrow keys to a focused slider, and up and down to the page", () => {
    mount("growth-question");
    const before = current();
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowRight" });
    expect(current()).toBe(before);
    expect(fireEvent.keyDown(window, { key: "ArrowDown" })).toBe(true);
    expect(current()).toBe(before);
  });

  it("underlines book terms with our definition and the section, never a page", () => {
    mount("growth-parameters");
    expect(screen.getAllByRole("tooltip").some((t) => t.textContent!.includes("DDIA 1e, ch. 1, Describing Load"))).toBe(true);
    expect(document.body.textContent).not.toMatch(/\bp\. ?\d/);
  });

  it("ends with the chapter's scenarios, with their time limits", () => {
    mount(items.at(-1)!.key);
    expect(scenarios).toHaveLength(2);
    expect(screen.getByText("Home timeline for 50 million users")).toBeTruthy();
    expect(screen.getByText("30:00")).toBeTruthy();
  });

  it("keeps the punctuation after a book term on the term's line", () => {
    const { container } = render(<p><Rich text="Judged by **throughput**: records a second, or **latency**." terms={terms} /></p>);
    const glued = [...container.querySelectorAll(".scn-term-glue")];
    expect(glued.map((g) => [g.firstElementChild!.firstChild!.textContent, g.lastChild!.textContent])).toEqual([["throughput", ":"], ["latency", "."]]);
    // The colon moved into the span, not copied: the text after it starts with the space.
    expect(glued[0].nextSibling!.textContent).toBe(" records a second, or ");
  });
});

describe("inline code in lesson text", () => {
  it("renders backticks as code, never literally", () => {
    const { container } = render(<p><Rich text="Call `db_set` then `tail -n 1`." terms={terms} /></p>);
    expect([...container.querySelectorAll("code")].map((c) => c.textContent)).toEqual(["db_set", "tail -n 1"]);
    expect(container.textContent).toBe("Call db_set then tail -n 1.");
  });

  it("chapter 3's first step shows the book note without backticks", () => {
    const s3 = parseLesson(readFileSync("content/ddia-1e/ch03/lesson.md", "utf8"));
    const book = s3[0].steps[0].book;
    expect(book).toContain("`");
    const { container } = render(<p><Rich text={book} terms={loadTerms("ddia-1e", 3)} /></p>);
    expect(container.textContent).not.toContain("`");
    expect(container.querySelector("code")).not.toBeNull();
  });
});

describe("holding an arrow key (owner report, 11 Dec 2026)", () => {
  it("writes the URL once the step settles, and survives a browser that refuses replaceState", () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(window.history, "replaceState").mockImplementation(() => { throw new Error("Attempt to use history.replaceState() more than 100 times per 10 seconds"); });
    try {
      mount();
      for (let k = 0; k < 150; k++) fireEvent.keyDown(window, { key: k < 75 ? "ArrowRight" : "ArrowLeft" });
      expect(spy.mock.calls.length).toBeLessThanOrEqual(1);
      vi.advanceTimersByTime(1000);
      expect(spy.mock.calls.length).toBeLessThanOrEqual(2);
      expect(document.querySelector(".scn-step-title")).not.toBeNull();
    } finally {
      spy.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe("the book passage (owner report, 11 Dec 2026)", () => {
  it("shows in full on the first step of a lesson step, and only its reference on the next steps that share it", () => {
    const k = items.findIndex((x, j) => j > 0 && x.lesson.id === items[j - 1].lesson.id);
    expect(k).toBeGreaterThan(0);
    mount(items[k - 1].key);
    const full = document.querySelector("div.scn-book")!;
    expect(full.textContent).toContain(items[k].lesson.book.slice(0, 20).replace(/[*`]/g, "").slice(0, 10));
    cleanup();
    mount(items[k].key);
    expect(document.querySelector("div.scn-book")).toBeNull();
    const again = document.querySelector(".scn-book-again")!;
    expect(again.textContent).toBe(items[k].lesson.ref.replace(/\.$/, ""));
  });
});

describe("a predict step whose book passage is folded (chapter 3, 11 Dec 2026)", () => {
  it("leaves no predict card behind on the steps after it", () => {
    const s3 = parseLesson(readFileSync("content/ddia-1e/ch03/lesson.md", "utf8"));
    render(<ChapterLesson chapter="ddia-1e/3" sections={s3} terms={loadTerms("ddia-1e", 3)} title="Chapter 3" scenarios={chapterScenarios("ddia-1e", 3)} startAt="compaction-limits" />);
    expect(document.querySelectorAll(".scn-predict")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /one lookup per key/i }));
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(document.querySelectorAll(".scn-predict")).toHaveLength(0);
  }, 120_000);
});

describe("stage captions", () => {
  it("drop 'Packets illustrate' where nothing moves", async () => {
    const { stripPackets } = await import("./ChapterLesson");
    expect(stripPackets("Packets illustrate. Book names come from the chapter.")).toBe("Book names come from the chapter.");
    expect(stripPackets("Packets illustrate; numbers are the book's facts.")).toBe("Numbers are the book's facts.");
  });
});
