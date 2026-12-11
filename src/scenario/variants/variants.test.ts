// GH-89 gate: every variant of every capstone is a scenario that works. For each seed the files parse
// (references still state the domain exactly), the best reference passes every test case in the
// simulator or meets every counted requirement, and the worst reference does not; the gate the
// authored scenario already passes, now for each knob set.
import { describe, expect, it, vi } from "vitest";
import { ScenarioHidden, ScenarioPublic } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { modelCodeGrade } from "@/src/review/modelGrade";
import { simulate } from "@/src/sim/des";
import { knobIndexes, nextSeed, splitVariant, variantCount, variantId } from "./core";
import { VARIANTS, variantInfo } from "./index";

vi.mock("server-only", () => ({}));
const { loadHidden } = await import("@/src/content/hidden");

const ids = Object.keys(VARIANTS);
const seeds = (id: string) => Array.from({ length: variantCount(VARIANTS[id]) }, (_, i) => i + 1);
const passesSim = (s: ScenarioPublic, graph: ScenarioPublic["referenceSolutions"][number]["graph"]) =>
  s.testCases.every((tc) => simulate(graph, tc, { maxRequests: 5000 }).invariants.every((i) => i.pass));
const passesCounts = (s: ScenarioPublic, h: ScenarioHidden, model: unknown) => modelCodeGrade(s, h, model).requirements.every((r) => r.pass);

describe("variant ids and seeds", () => {
  it("round trip, and seed 1 is the plain id", () => {
    expect(variantId("a.1.b", 1)).toBe("a.1.b");
    expect(splitVariant("a.1.b")).toEqual({ base: "a.1.b", seed: 1 });
    expect(splitVariant(variantId("a.1.b", 7))).toEqual({ base: "a.1.b", seed: 7 });
  });
  it("never offers the seed just played", () => {
    for (const r of [0, 0.2, 0.5, 0.99]) for (let cur = 1; cur <= 9; cur++) {
      const n = nextSeed(9, cur, () => r);
      expect(n).not.toBe(cur);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(9);
    }
  });
  it("maps every seed to a different knob set, seed 1 to the defaults", () => {
    for (const id of ids) {
      const sets = seeds(id).map((s) => knobIndexes(VARIANTS[id], s).join());
      expect(new Set(sets).size).toBe(sets.length);
      expect(sets[0]).toMatch(/^0(,0)*$/);
    }
  });
  it("refuses a seed that does not exist", () => {
    expect(() => loadScenario("ddia-1e.1.home-timeline@999")).toThrow();
    expect(variantInfo("ddia-1e.1.home-timeline@3")).toMatchObject({ baseId: "ddia-1e.1.home-timeline", seed: 3, count: 27 });
  });
});

describe.each(ids)("%s", (id) => {
  const authored = { pub: loadScenario(id), hidden: loadHidden(id) };
  const best = [...authored.pub.referenceSolutions].sort((a, b) => b.rank - a.rank)[0].id;
  const worst = [...authored.pub.referenceSolutions].sort((a, b) => a.rank - b.rank)[0].id;

  it("has seed 1 as the authored scenario", () => {
    expect(loadScenario(variantId(id, 1))).toEqual(authored.pub);
  });

  it.each(seeds(id).slice(1))("variant %i parses, differs from the authored one and keeps its references honest", (seed) => {
    const vid = variantId(id, seed);
    const pub = ScenarioPublic.parse(loadScenario(vid));
    const hidden = ScenarioHidden.parse(loadHidden(vid));
    expect(pub.id).toBe(vid);
    expect(hidden.id).toBe(vid);
    // What the learner can ask or is measured against has moved, not only a label.
    expect(JSON.stringify([pub.testCases, pub.domain, pub.workload, pub.contextMd, hidden.facts, hidden.estimateBands, hidden.requirements])).not.toBe(
      JSON.stringify([authored.pub.testCases, authored.pub.domain, authored.pub.workload, authored.pub.contextMd, authored.hidden.facts, authored.hidden.estimateBands, authored.hidden.requirements]),
    );
    const ref = (rid: string) => pub.referenceSolutions.find((r) => r.id === rid)!;
    if (pub.grading === "sim") {
      expect(passesSim(pub, ref(best).graph), `${ref(best).title} should pass`).toBe(true);
      expect(passesSim(pub, ref(worst).graph), `${ref(worst).title} should fail`).toBe(false);
    } else {
      expect(passesCounts(pub, hidden, ref(best).model), `${ref(best).title} should meet every counted requirement`).toBe(true);
      expect(passesCounts(pub, hidden, ref(worst).model), `${ref(worst).title} should miss one`).toBe(false);
    }
    for (const b of hidden.estimateBands) expect(b.low).toBeLessThan(b.high);
  }, 60_000);
});
