// The step text and the picture agree on numbers (GH-50 rule 3): what can be checked from data.
import { describe, expect, it } from "vitest";
import { CHAPTERS } from "./chapters";
import { bindStep } from "./bind";
import { flowRates, MIN_RATE, visualRate } from "./packets";
import type { SceneBlock, StepState } from "./types";

const blocks = Object.values(CHAPTERS).flatMap((c) => c.blocks);
function bound(block: SceneBlock, base = block.base ?? 1): StepState[] {
  const m = block.metrics(base);
  const out: StepState[] = [];
  block.scene.steps.forEach((s, k) => out.push(bindStep(s, m, out[k - 1], block.series?.() ?? {})));
  return out;
}

describe("pictures agree with the numbers", () => {
  it("bead rates follow the flows' real rates", () => {
    expect(flowRates([3880, 120])[0] / flowRates([3880, 120])[1]).toBeCloseTo(3880 / 120);
    expect(flowRates([3880, 120])[0]).toBeCloseTo(visualRate(3880));
    expect(flowRates([1e6, 1])[1]).toBe(MIN_RATE);
    expect(flowRates([0, 5])).toEqual([0, visualRate(5)]);
    // A post fanned out to 75 inboxes weighs its copies, so it outweighs the reads.
    const [reads, posts] = flowRates([300_000, 4_600], [1, 75]);
    expect(posts / reads).toBeCloseTo((4_600 * 75) / 300_000);
  });

  it("97% reads draw about 30 beads for every write (growth/parameters)", () => {
    const block = blocks.find((b) => b.scene.id === "growth")!;
    const step = bound(block).find((s) => s.id === "parameters")!;
    const rates = flowRates(step.flows.map((f) => f.perSecond));
    const read = rates[step.flows.findIndex((f) => f.link === "db-read")];
    const write = rates[step.flows.findIndex((f) => f.link === "db-write")];
    expect(read / write).toBeGreaterThan(20);
  });
});
