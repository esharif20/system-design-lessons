// @vitest-environment jsdom
// The chapter page on a 390px phone, stepped from first step to last with Next in the bottom bar.
// jsdom has no layout, so the stage and every label card report sizes as a browser would: the stage
// 358x448 (scene.css at 390x844) and a card from its text. Resize observers fire as they observe, as
// Chrome's do on the next frame. With that, the tag-to-marker loop of GH-54 item 1 shows up here as
// React's "Maximum update depth exceeded" on chapter 2's résumé steps.
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { loadTerms } from "@/src/content";
import { CHAPTERS } from "./chapters";
import { chapterItems } from "./chapter";
import { ChapterLesson } from "./ChapterLesson";
import { parseLesson } from "./lesson";

vi.mock("next/link", () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }));

const STAGE = { width: 358, height: 448 };
const restore: (() => void)[] = [];

beforeAll(() => {
  class Observer {
    constructor(private cb: ResizeObserverCallback) {}
    observe(el: Element) { this.cb([{ target: el, contentRect: STAGE } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver); }
    unobserve() {}
    disconnect() {}
    takeRecords() { return []; }
  }
  Object.assign(globalThis, { ResizeObserver: Observer, IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } } });
  // A phone that prefers reduced motion: no animation, the phone layout.
  window.matchMedia = ((q: string) => ({ matches: q.includes("max-width") || q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
  // About 7px a character in the 12px label face, plus padding; one 21px line.
  for (const [key, get] of [["offsetWidth", (el: HTMLElement) => (el.textContent ?? "").length * 7 + 12], ["offsetHeight", () => 21]] as const) {
    const was = Object.getOwnPropertyDescriptor(HTMLElement.prototype, key)!;
    Object.defineProperty(HTMLElement.prototype, key, { configurable: true, get() { return get(this); } });
    restore.push(() => Object.defineProperty(HTMLElement.prototype, key, was));
  }
});
afterAll(() => restore.forEach((f) => f()));
afterEach(cleanup);

describe.each([1, 2])("chapter %i at 390px", (n) => {
  const chapter = `ddia-1e/${n}`;
  const sections = parseLesson(readFileSync(`content/ddia-1e/ch0${n}/lesson.md`, "utf8"));
  const items = chapterItems(sections, CHAPTERS[chapter].blocks);

  it("steps through every step with no console error, and ends without an active Next", () => {
    const errors: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a) => { errors.push(a.map(String).join(" ").slice(0, 200)); });
    try {
      const { container } = render(<ChapterLesson chapter={chapter} sections={sections} terms={loadTerms("ddia-1e", n)} title={`Chapter ${n}`} />);
      const next = () => container.querySelector<HTMLButtonElement>(".scn-bottombar .scn-next")!;
      for (let k = 1; k < items.length; k++) {
        expect(next().disabled, items[k - 1].key).toBe(false);
        act(() => { fireEvent.click(next()); });
        expect(errors, items[k].key).toEqual([]);
      }
      expect(next().disabled).toBe(true);
      expect(next().textContent).toBe("End of the chapter");
    } finally {
      spy.mockRestore();
    }
  }, 300_000);
});

// A long flag on a crowded phone stage once made label placement flip between two layouts for ever
// (React's "Maximum update depth exceeded"). Placement must settle, or give up, after a few passes.
describe("a long flag at 390px", () => {
  it("settles without an update loop", () => {
    const chapter = "ddia-1e/1";
    const sections = parseLesson(readFileSync("content/ddia-1e/ch01/lesson.md", "utf8"));
    const block = CHAPTERS[chapter].blocks.find((b) => b.scene.id === "reliability")!;
    const step = block.scene.steps.find((s) => s.id === "failure")!;
    const was = step.flags;
    step.flags = [...(was ?? []).filter((f) => f.at !== "lb"), { at: "lb", text: "Failure: {load.err.1|pct} of requests get errors", level: "bad", when: "load.failing.1" }];
    const errors: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a) => { errors.push(a.map(String).join(" ").slice(0, 200)); });
    try {
      render(<ChapterLesson chapter={chapter} sections={sections} terms={loadTerms("ddia-1e", 1)} title="Chapter 1" startAt="reliability-failure" />);
      expect(errors).toEqual([]);
    } finally {
      spy.mockRestore();
      step.flags = was;
    }
  });
});
