// @vitest-environment jsdom
// "What if" (GH-73) and predict, then reveal (GH-74) on the chapter 1 page: switching mechanism
// changes chips and stage, a step change resets to the step as written; a predict step masks its
// chips until answered or skipped, remembers the answer, and never blocks the step keys.
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ch01 } from "@/content/ddia-1e/ch01/chapter";
import { loadTerms } from "@/src/content";
import { bindStep } from "./bind";
import { ChapterLesson } from "./ChapterLesson";
import { parseLesson } from "./lesson";
import { maskStep, predictKey } from "./Predict";
import { applyWhatIf } from "./WhatIf";

vi.mock("next/link", () => ({ default: ({ href, children, ...p }: { href: string; children: React.ReactNode }) => <a href={href} {...p}>{children}</a> }));

beforeAll(() => {
  const Observer = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
  Object.assign(globalThis, { IntersectionObserver: Observer, ResizeObserver: Observer });
  window.matchMedia = ((q: string) => ({ matches: !q.includes("max-width"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
});
beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

const sections = parseLesson(readFileSync("content/ddia-1e/ch01/lesson.md", "utf8"));
const terms = loadTerms("ddia-1e", 1);
const mount = (startAt: string) => render(<ChapterLesson chapter="ddia-1e/1" sections={sections} terms={terms} title="Chapter 1" startAt={startAt} />);
const title = () => document.querySelector(".scn-step-title")!.textContent;
const chipValues = () => [...document.querySelectorAll(".scn-chips .scn-chip:not([data-note]) .scn-chip-value")].map((c) => c.textContent);
const chipLabels = () => [...document.querySelectorAll(".scn-chips .scn-chip:not([data-note]) .scn-chip-label")].map((c) => c.textContent);

beforeAll(() => { mount("fanout-load").unmount(); }, 180_000);

const fanoutBlock = ch01.blocks.find((b) => b.scene.id === "fanout")!;
const writeSpec = fanoutBlock.scene.steps.find((s) => s.id === "write")!;

describe("applyWhatIf and maskStep", () => {
  const step = bindStep(writeSpec, fanoutBlock.metrics(1));
  it("lays an option over the step and marks moved chips", () => {
    const read = applyWhatIf(step, "read");
    expect(read.show).not.toContain("cache");
    expect(read.flows.some((f) => f.link === "store-read" && f.fanout! > 1)).toBe(true);
    expect(read.chips.find((c) => c.id === "lookups")!.changed).toBe(true);
    expect(read.id).toBe(step.id);
    expect(applyWhatIf(step, null)).toBe(step);
  });
  it("masks every number before a prediction", () => {
    const m = maskStep(step);
    expect(m.chips.every((c) => c.value === "?")).toBe(true);
    expect(m.util).toEqual({});
    expect(m.flags).toEqual([]);
  });
});

describe("what if", () => {
  it("switches the fan-out step between write, read and hybrid, and resets on a step change", () => {
    mount("fanout-write");
    const group = screen.getByRole("radiogroup", { name: "Design" });
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual(["Fan-out on write", "Fan-out on read", "Hybrid"]);
    expect(radios[0].getAttribute("aria-checked")).toBe("true");
    const before = chipValues();

    fireEvent.click(radios[1]);
    expect(chipValues()).not.toEqual(before);
    expect(chipLabels()).toContain("Post store load");
    expect(document.querySelector(".scn-whatif-note")!.textContent).toContain("Book: Describing Load");
    expect(document.querySelector(".scn-chip[data-changed]")).toBeTruthy();
    // The panel leads with the option, and says its own text describes the base.
    const showing = document.querySelector(".scn-showing")!;
    expect(showing.textContent).toContain("Showing: Fan-out on read");
    expect(showing.textContent).toContain("The text below describes Fan-out on write");
    expect(document.querySelector(".scn-step-text")!.hasAttribute("data-dimmed")).toBe(true);
    expect(document.querySelector(".scn-callout")!.hasAttribute("data-dimmed")).toBe(true);

    // Arrow keys move within the group and leave the step alone.
    const t = title();
    fireEvent.keyDown(radios[1], { key: "ArrowRight" });
    expect(title()).toBe(t);
    expect(within(group).getAllByRole("radio")[2].getAttribute("aria-checked")).toBe("true");
    expect(chipLabels()).toContain("Timeline p99");

    // Next step, then back: the step is as written again.
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(title()).toBe(t);
    expect(within(screen.getByRole("radiogroup", { name: "Design" })).getAllByRole("radio")[0].getAttribute("aria-checked")).toBe("true");
    expect(chipValues()).toEqual(before);
    expect(document.querySelector(".scn-showing")).toBeNull();
    expect(document.querySelector(".scn-step-text")!.hasAttribute("data-dimmed")).toBe(false);
  });

  it("has a break option that says it is our example when it is", () => {
    mount("scaling-overload");
    fireEvent.click(screen.getByRole("radio", { name: "Scale out" }));
    expect(document.querySelector(".scn-whatif-note")!.textContent).toContain("Our example");
  });
});

describe("predict, then reveal", () => {
  it("masks the chips and hides the numbers until an answer", () => {
    mount("fanout-read");
    expect(chipValues().every((v) => v === "?")).toBe(true);
    expect(document.querySelector(".scn-callout")).toBeNull();
    expect(document.querySelector(".scn-book")!.textContent).toContain("Shown after you answer");
    fireEvent.click(screen.getByRole("button", { name: "It struggles to keep up" }));
    expect(chipValues().some((v) => v === "?")).toBe(false);
    const panel = document.querySelector(".scn-predict")!;
    expect(panel.textContent).toContain("You said “It struggles to keep up”");
    expect(panel.textContent).toContain("Book: Describing Load");
    expect(panel.textContent).toContain("our simulator");
    expect(JSON.parse(window.localStorage.getItem(predictKey("ddia-1e/1"))!)).toEqual({ "fanout-read": "struggles" });
  });

  it("Skip reveals without storing an answer", () => {
    mount("fanout-read");
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(chipValues().some((v) => v === "?")).toBe(false);
    expect(document.querySelector(".scn-predict")!.textContent).toContain("The book’s answer");
    expect(window.localStorage.getItem(predictKey("ddia-1e/1"))).toBeNull();
  });

  it("shows the stored answer on a revisit, and asks again on request", () => {
    window.localStorage.setItem(predictKey("ddia-1e/1"), JSON.stringify({ "fanout-read": "easy" }));
    mount("fanout-read");
    expect(document.querySelector(".scn-predict")!.textContent).toContain("You said “Easily”");
    expect(chipValues().some((v) => v === "?")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Ask me again" }));
    expect(chipValues().every((v) => v === "?")).toBe(true);
  });

  it("never blocks the step keys", () => {
    mount("fanout-read");
    const t = title();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(title()).not.toBe(t);
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(title()).toBe(t);
  });
});
