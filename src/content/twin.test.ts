// GH-106: the disguised twin teaches the URL shortener's lesson without naming it before the run.
import { describe, expect, it } from "vitest";
import { loadScenario } from "./index";
import { sliceId } from "./slices";

const WORDS = /cache|caching|cdn|shortener|short link|redirect|memoi[sz]/i;

// Every string the learner can read before the run: the reference designs and the sources come after.
const beforeTheRun = (s: ReturnType<typeof loadScenario>) =>
  [s.title, s.briefMd, s.contextMd, s.product?.title, s.slice?.title, s.simScale?.noteMd,
    ...s.estimates.flatMap((e) => [e.label, e.unit]),
    ...s.testCases.flatMap((t) => [t.label, ...t.load.operations.map((o) => o.name), ...t.invariants.map((i) => i.id)]),
    ...s.probes.flatMap((p) => [p.label]),
    ...Object.values(s.levels ?? {}).flatMap((l) => [l.scopeMd, l.passMd, ...l.useCases]),
    ...s.pairs.flatMap((p) => [p.a.title, p.a.md, p.b.title, p.b.md])].filter((x): x is string => !!x);

describe("player-profiles launch-night", () => {
  for (const level of ["mid", "senior", "staff"] as const) {
    it(`names no pattern word before the run, at ${level}`, () => {
      const s = loadScenario(sliceId("player-profiles", "launch-night", level));
      const text = beforeTheRun(s);
      expect(text.length).toBeGreaterThan(10);
      for (const t of text) expect(t, t).not.toMatch(WORDS);
    });
  }
  it("points at the lesson it reveals", () => {
    const s = loadScenario(sliceId("player-profiles", "launch-night", "mid"));
    expect(s.disguise?.revealsAs).toBe("slice.url-shortener.redirect-storm");
    expect(loadScenario(sliceId("url-shortener", "redirect-storm", "mid")).title).toBeTruthy();
  });
});
