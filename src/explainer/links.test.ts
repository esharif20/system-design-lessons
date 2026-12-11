import { describe, expect, it } from "vitest";
import { loadScenario, loadTerms } from "@/src/content";
import { CHAPTERS } from "@/src/scene/chapters";
import { chapterItems } from "@/src/scene/chapter";
import { loadLesson } from "@/src/scene/load";
import { loadProblems } from "@/src/problems/load";
import { chapterScenarios, chapterTries, lessonsFor } from "./data";
import { conceptIn, linkIndex, placements, revisits, tries } from "./links";

const load = (n: number) => {
  const sections = loadLesson("ddia-1e", n)!;
  const terms = loadTerms("ddia-1e", n);
  const scenarios = chapterScenarios("ddia-1e", n);
  return { sections, terms, scenarios, blocks: CHAPTERS[`ddia-1e/${n}`].blocks, index: linkIndex(sections, terms, scenarios) };
};

describe.each([1, 2])("chapter %i links", (n) => {
  const { sections, terms, scenarios, blocks, index } = load(n);

  it("resolves every scenario concept to at least one step", () => {
    expect(scenarios.length).toBeGreaterThan(0);
    for (const s of scenarios) {
      for (const c of loadScenario(s.id).concepts) expect(index.stepsFor(s.id, c.term), `${s.id}: ${c.term}`).not.toHaveLength(0);
    }
  });

  it("offers each scenario back on the steps that teach it", () => {
    for (const s of scenarios) {
      for (const c of s.concepts!) {
        for (const step of index.stepsFor(s.id, c.term)) expect(index.practiceFor(step).map((p) => p.id)).toContain(s.id);
      }
    }
  });

  it("gives every concept a link whose ?step= is a step the chapter page has", () => {
    const keys = chapterItems(sections, blocks).map((x) => x.key);
    for (const s of scenarios) {
      const links = revisits({ book: "ddia-1e", n }, sections, blocks, terms, s);
      expect(links.map((l) => l.term)).toEqual(s.concepts!.map((c) => c.term));
      for (const l of links) expect(keys).toContain(l.key);
    }
  });
});

describe("chapter 1 specifics", () => {
  const { sections, terms, scenarios, blocks } = load(1);
  const home = scenarios.find((s) => s.id === "ddia-1e.1.home-timeline")!;
  const links = revisits({ book: "ddia-1e", n: 1 }, sections, blocks, terms, home);

  it("opens the step that names the term, numbered as the tree numbers it", () => {
    const fanOut = links.find((l) => l.term === "fan-out")!;
    expect(fanOut.href).toBe(`/books/ddia-1e/ch01?step=${fanOut.key}`);
    expect(fanOut.key).toMatch(/^fanout-/);
    expect(fanOut.n).toMatch(/^3\.\d+$/);
  });

  it("reads the concept out of feedback, and none where none is named", () => {
    expect(conceptIn("Report a high percentile, not the mean.", links)?.term).toBe("percentiles");
    expect(conceptIn("The fan-out per post is not stated.", links)?.term).toBe("fan-out");
    expect(conceptIn("Add a queue.", links)).toBeUndefined();
  });
});

describe("small problems", () => {
  const ch1 = { book: "ddia-1e", n: 1 };
  const { sections, blocks } = load(1);
  const problems = loadProblems();
  const find = (id: string) => problems.find((p) => p.id === id)!;
  const titleOf = (id: string) => sections.flatMap((s) => s.steps).find((s) => s.id === id)!.title;

  it("places a problem on one step of each section it cites", () => {
    expect(placements(ch1, sections, find("slow-model-call")).map(titleOf)).toEqual(["Queues create the tail"]);
    expect(placements(ch1, sections, find("celebrity-timeline")).map(titleOf)).toEqual(["Two ways to build a timeline"]);
  });

  it("places nothing for a chapter or section the lesson does not have", () => {
    const p = find("slow-model-call");
    expect(placements(ch1, sections, { ...p, refs: [{ book: "ddia-1e", chapter: 1, section: "No such section" }] })).toEqual([]);
    expect(placements(ch1, sections, { ...p, refs: [{ book: "ddia-1e", chapter: 11, section: "Describing Performance" }] })).toEqual([]);
  });

  it("offers at most two on a step, warm-ups first", () => {
    const p = find("slow-model-call");
    const three = (["stretch", "core", "warmup"] as const).map((tier) => ({ ...p, id: tier, tier }));
    expect(Object.values(tries(ch1, sections, three))[0].map((t) => t.id)).toEqual(["warmup", "core"]);
  });

  it("links every chip to its problem page", () => {
    const all = Object.values(chapterTries("ddia-1e", 1)).flat();
    expect(all.length).toBeGreaterThan(0);
    for (const t of all) expect(t.href).toBe(`/practice/${t.id}`);
  });

  it("says where a pattern is taught, with a ?step= the chapter page has", () => {
    const lessons = lessonsFor("P14");
    expect(lessons.map((l) => l.title)).toContain("Queues create the tail");
    const keys = chapterItems(sections, blocks).map((x) => x.key);
    for (const l of lessons) expect(keys).toContain(decodeURIComponent(l.href.split("?step=")[1]));
    // P6 problems (GH-86) cite chapter 3, so the pattern is taught there.
    expect(lessonsFor("P6").map((l) => l.chapter)).toContain(3);
    expect(lessonsFor("P15")).toEqual([]);
  });
});
