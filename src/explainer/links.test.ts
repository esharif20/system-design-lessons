import { describe, expect, it } from "vitest";
import { loadScenario, loadTerms } from "@/src/content";
import { CHAPTERS } from "@/src/scene/chapters";
import { chapterItems } from "@/src/scene/chapter";
import { loadLesson } from "@/src/scene/load";
import { chapterScenarios } from "./data";
import { conceptIn, linkIndex, revisits } from "./links";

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
