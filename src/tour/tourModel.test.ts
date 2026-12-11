import { describe, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import { TOUR_SLICE } from "@/src/home/loop";
import { analyse } from "@/src/sim";
import { TOUR_CALL } from "./steps";
import { findBreak, judge } from "./tourModel";

const s = loadScenario(TOUR_SLICE);
const graph = s.referenceSolutions.find((r) => r.id === "cache-aside")!.graph;
const run = async (g: typeof graph, tc: (typeof s.testCases)[number]) => analyse(g, tc);

describe("the tour's run", () => {
  it("finds where the cache-aside design first breaks, and which box goes first", async () => {
    const { breaking, points } = await findBreak(graph, s.testCases[0], run);
    expect(breaking).toMatchObject({ at: 2, first: "app" });
    expect(points[0]).toMatchObject({ x: 1, pass: true });
  });
  it("reports ×1 when the design already fails", async () => {
    const bad = s.referenceSolutions.find((r) => r.id === "every-read")!.graph;
    const { breaking } = await findBreak(bad, s.testCases[0], run);
    expect(breaking).toMatchObject({ at: 1, first: "db" });
  });
  it("marks the locked call: right box, one step high", async () => {
    const { breaking } = await findBreak(graph, s.testCases[0], run);
    const v = judge(TOUR_CALL, breaking)!;
    expect(v).toMatchObject({ firstRight: true, breakingExact: false, gap: 1 });
    expect(v.line).toContain("1 step high");
  });
  it("has no verdict when nothing breaks", () => {
    expect(judge(TOUR_CALL, { at: null })).toBeNull();
  });
});
