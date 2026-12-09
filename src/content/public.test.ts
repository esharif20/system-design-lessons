// The owner's rule: PDF pages never reach the browser. Each exit is checked on the real content, which
// does carry pages (they stay in the files for the citation check).
import { describe, expect, it, vi } from "vitest";
import { loadScenario, loadTerms } from "@/src/content";
import { reveal } from "@/src/scenario/reveal";
import { toView } from "@/src/scenario/view";
import { publicTerms } from "./public";

const SCENARIOS = ["ddia-1e.1.home-timeline", "ddia-1e.1.llm-latency-budget"];
const pageKeys = (v: unknown): number => JSON.stringify(v).match(/"page"\s*:/g)?.length ?? 0;

describe("no PDF page leaves the server", () => {
  it("the files still hold pages, so these checks are not vacuous", () => {
    expect(pageKeys(loadTerms("ddia-1e", 1))).toBeGreaterThan(0);
    expect(pageKeys(SCENARIOS.map(loadScenario))).toBeGreaterThan(0);
  });

  it("chapter page terms keep book, chapter and section", () => {
    const t = publicTerms(loadTerms("ddia-1e", 1));
    expect(pageKeys(t)).toBe(0);
    expect(t[0].ref).toMatchObject({ book: "ddia-1e", chapter: 1 });
    expect(t.every((x) => x.ref.section)).toBe(true);
  });

  it.each(SCENARIOS)("%s: the scenario view and the /reveal response", async (id) => {
    expect(pageKeys(toView(loadScenario(id)))).toBe(0);
    const r = await reveal({ userId: null, scenario: loadScenario, submittedSession: vi.fn() }, id);
    expect(pageKeys(r)).toBe(0);
    expect(r.references.length).toBeGreaterThan(0);
  });
});
