// The scheduled case added to the home-timeline capstone (GH-96) must not change how any reference
// is graded: the capstone passes only when every case passes (src/progress/recordCapstone.ts).
import { describe, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import { simulate } from "@/src/sim";

const s = loadScenario("ddia-1e.1.home-timeline");
const passes = (g: Parameters<typeof simulate>[0], id: string) => simulate(g, s.testCases.find((t) => t.id === id)!, { maxRequests: 5000 }).invariants.every((i) => i.pass);

describe("the push-lands case", () => {
  it("leaves every reference's capstone verdict as it was", () => {
    const others = s.testCases.filter((t) => t.id !== "push-lands").map((t) => t.id);
    for (const r of s.referenceSolutions) {
      const before = others.every((id) => passes(r.graph, id));
      const after = before && passes(r.graph, "push-lands");
      expect(after, r.id).toBe(before);
    }
    expect(Object.fromEntries(s.referenceSolutions.map((r) => [r.id, passes(r.graph, "push-lands")]))).toEqual({ "fanout-on-read": false, "fanout-on-write": true, hybrid: true });
  });

  it("plays the push at 19:05 on the timeline", () => {
    const tc = s.testCases.find((t) => t.id === "push-lands")!;
    const fanoutOnRead = s.referenceSolutions.find((r) => r.id === "fanout-on-read")!.graph;
    const w = simulate(fanoutOnRead, tc, { maxRequests: 50_000 }).series!.windows;
    const at = (t: number) => w.find((x) => x.atS === t)!;
    expect(at(65).rps).toBeGreaterThan(2 * at(30).rps);
    expect(at(65).ops.home_timeline.p99Ms).toBeGreaterThan(250);
    // Fanout-on-read is already behind before the push; the push makes the backlog grow faster.
    expect(at(65).ops.home_timeline.p99Ms).toBeGreaterThan(2 * at(30).ops.home_timeline.p99Ms);
  });
});
