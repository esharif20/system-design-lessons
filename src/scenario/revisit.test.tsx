// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { loadScenario, loadTerms } from "@/src/content";
import { publicTerms } from "@/src/content/public";
import { chapterScenarios } from "@/src/explainer/data";
import { EndCards } from "@/src/explainer/EndCards";
import { revisits } from "@/src/explainer/links";
import { PracticeChip } from "@/src/explainer/PracticeChip";
import { CHAPTERS } from "@/src/scene/chapters";
import { loadLesson } from "@/src/scene/load";
import { BriefPanel } from "./BriefPanel";
import { EndScreen } from "./EndScreen";
import { ModelResults } from "./ModelResults";
import { toView } from "./view";

afterEach(cleanup);

const sections = loadLesson("ddia-1e", 1)!;
const terms = publicTerms(loadTerms("ddia-1e", 1));
const scenarios = chapterScenarios("ddia-1e", 1);
const loaded = loadScenario("ddia-1e.1.home-timeline");
const view = { ...toView(loaded), revisit: revisits({ book: "ddia-1e", n: 1 }, sections, CHAPTERS["ddia-1e/1"].blocks, terms, { ...loaded, href: "" }) };

it("brief links each concept to its step, in a new tab", () => {
  render(<BriefPanel scenario={view} />);
  const links = screen.getAllByRole("link", { name: /^Revisit:/ });
  expect(links).toHaveLength(loaded.concepts.length);
  for (const a of links) {
    expect(a.getAttribute("href")).toMatch(/^\/books\/ddia-1e\/ch01\?step=/);
    expect(a.getAttribute("target")).toBe("_blank");
  }
});

it("a failed rubric item with a known concept links to it; a passed or unknown one does not", () => {
  const grade = {
    code: { estimates: [], invariantsPassed: 0, invariantsTotal: 0, factsAsked: 0, factsThatMatter: 0 },
    rubric: [
      { id: "r_percentile", pass: false, critique: "Only the mean is reported." },
      { id: "r_async", pass: false, critique: "Posts wait on every write." },
      { id: "r_celebrity", pass: true, critique: "The fan-out hybrid is there." },
    ],
    validated: false as const,
  };
  render(<EndScreen grade={grade} nodeLabel={(id) => id} scenario={view as never} />);
  const links = screen.getAllByRole("link");
  expect(links).toHaveLength(1);
  expect(links[0].textContent).toContain("Revisit: percentiles");
});

it("a failed requirement links to its concept", () => {
  const revisit = [{ term: "data locality", key: "k", n: "4.5", href: "/books/ddia-1e/ch02?step=k" }];
  const model = { counts: [], gaps: [], requirements: [{ id: "a", check: "Data locality keeps the view to one read", pass: false, by: "code" as const }] };
  render(<ModelResults model={model} scenario={{ charts: [], referenceSolutions: [], revisit }} />);
  expect(screen.getByRole("link", { name: /data locality, step 4\.5/ }).getAttribute("href")).toBe("/books/ddia-1e/ch02?step=k");
});

it("offers practice on a step that teaches a concept and not elsewhere", () => {
  const taught = view.revisit.find((l) => l.term === "percentiles")!;
  expect(taught).toBeDefined();
  render(<PracticeChip stepId="3.10" sections={sections} terms={terms} scenarios={scenarios} />);
  expect(screen.getByRole("link", { name: `Practise this: ${loaded.title}` }).getAttribute("href")).toBe("/books/ddia-1e/ch01/home-timeline");
  cleanup();
  const { container } = render(<PracticeChip stepId="2.4" sections={sections} terms={terms} scenarios={scenarios} />);
  expect(container.textContent).toBe("");
});

it("chapter-end cards list the sections each practice exercises", () => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  render(<EndCards scenarios={scenarios} />);
  expect(screen.getByText("Exercises: Describing Load · Describing Performance · Approaches for Coping with Load")).toBeDefined();
});
