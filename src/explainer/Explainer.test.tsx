// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { chapterScenarios, loadExplainer } from "./data";
import { Explainer } from "./Explainer";
import { STEPS } from "./steps";

beforeAll(() => {
  const Observer = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
  Object.assign(globalThis, { IntersectionObserver: Observer, ResizeObserver: Observer });
  window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as typeof window.matchMedia;
});
afterEach(cleanup);

const { explainer, diagrams, terms } = loadExplainer("ddia-1e", 1);
const scenarios = chapterScenarios("ddia-1e", 1);
const mount = (initialStep = 0) => render(<Explainer explainer={explainer} diagrams={diagrams} terms={terms} scenarios={scenarios} initialStep={initialStep} />);

describe("chapter 1 explainer", () => {
  it("renders every step: its title, key idea and a diagram", () => {
    STEPS.forEach((s, i) => {
      const { container, unmount } = mount(i);
      expect(screen.getAllByText(s.title).length).toBeGreaterThan(0);
      expect(screen.getByText(s.keyIdea)).toBeTruthy();
      expect(container.querySelector('section[aria-label="Diagram stage"]')!.textContent!.length).toBeGreaterThan(40);
      unmount();
    });
  });

  it("arrow keys and clicks move the step, and the prose follows the section", () => {
    mount();
    expect(screen.getByRole("heading", { name: "Say what the load is" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByRole("button", { name: /02\s*Count the fan-out/ }).getAttribute("aria-current")).toBe("step");
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByRole("heading", { name: "Describe performance with a distribution" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /01\s*Choose the load parameters/ }));
    expect(screen.getByRole("heading", { name: "Say what the load is" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByRole("button", { name: /01/ }).getAttribute("aria-current")).toBe("step");
  });

  it("leaves arrow keys to a focused slider", () => {
    mount();
    const slider = document.querySelector('input[type="range"]')!;
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(screen.getByRole("button", { name: /01/ }).getAttribute("aria-current")).toBe("step");
  });

  it("underlines book terms with our definition and the page", () => {
    mount();
    const tip = screen.getAllByRole("tooltip").find((t) => t.textContent!.includes("DDIA 1e, ch. 1, Describing Load, p. 29"));
    expect(tip).toBeTruthy();
  });

  it("ends with two scenario cards with time limit", () => {
    mount();
    expect(scenarios).toHaveLength(2);
    expect(screen.getByText("Home timeline for 50 million users")).toBeTruthy();
    expect(screen.getByText("30:00")).toBeTruthy();
  });
});

describe("keyboard", () => {
  it("leaves up and down arrows to page scrolling", () => {
    mount();
    const notPrevented = fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(notPrevented).toBe(true);
    expect(screen.getByRole("button", { name: /01/ }).getAttribute("aria-current")).toBe("step");
  });
});
