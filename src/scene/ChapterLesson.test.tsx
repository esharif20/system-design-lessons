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
import { ChapterLesson } from "./ChapterLesson";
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
const current = () => document.querySelector(".scn-step-title")!.textContent;

describe("chapter 1 page", () => {
  it("renders every step with a scene or chart on the stage and the book's example", () => {
    for (const it of items) {
      const { container, unmount } = mount(it.key);
      expect(container.querySelector(".scn-stagebox svg"), it.key).toBeTruthy();
      expect(container.querySelector(".scn-pending"), it.key).toBeNull();
      expect(container.querySelector(".scn-book")!.textContent, it.key).toContain(it.lesson.ref.replace(/\.$/, ""));
      unmount();
    }
  });

  it("arrow keys and the tree move between steps", () => {
    mount();
    const first = current();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(current()).not.toBe(first);
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(current()).toBe(first);
    fireEvent.click(screen.getByRole("button", { name: /Book example: Twitter's home timelines/ }));
    expect(current()).toBe("Two operations, very different volumes");
  });

  it("leaves arrow keys to a focused slider, and up and down to the page", () => {
    mount("growth-question");
    const before = current();
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowRight" });
    expect(current()).toBe(before);
    expect(fireEvent.keyDown(window, { key: "ArrowDown" })).toBe(true);
    expect(current()).toBe(before);
  });

  it("underlines book terms with our definition and the page", () => {
    mount("growth-parameters");
    expect(screen.getAllByRole("tooltip").some((t) => t.textContent!.includes("DDIA 1e, ch. 1, Describing Load, p. 29"))).toBe(true);
  });

  it("ends with the chapter's scenarios, with their time limits", () => {
    mount(items.at(-1)!.key);
    expect(scenarios).toHaveLength(2);
    expect(screen.getByText("Home timeline for 50 million users")).toBeTruthy();
    expect(screen.getByText("30:00")).toBeTruthy();
  });
});
