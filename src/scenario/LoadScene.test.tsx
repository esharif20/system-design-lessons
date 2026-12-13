import { describe, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import { loadView } from "./LoadScene";
import { toView } from "./view";

describe("the brief's load scene", () => {
  const s = toView(loadScenario("ddia-1e.1.home-timeline"));
  it("takes its numbers from the scenario's first test case", () => {
    const { view, rps } = loadView(s);
    expect(rps).toBe(s.testCases[0].load.rps);
    expect(view.tags.users).toBe("6,000 requests/s");
    const total = view.flows.reduce((a, f) => a + f.perSecond, 0);
    expect(total).toBeCloseTo(rps);
    expect(view.flows.map((f) => f.op).sort()).toEqual(["read", "write"]);
  });
  it("takes a burst's rate, and keeps the quiet one beside it", () => {
    const n = toView(loadScenario("slice.notifications.sale-email.mid"));
    const peak = n.testCases[0].schedule![0].rps + 70; // the sends, and the rest at their own rate
    const { view, rps, quietRps } = loadView(n);
    expect([Math.round(rps), quietRps]).toEqual([peak, 200]);
    expect(view.tags.users).toBe(`${peak.toLocaleString("en-GB")} requests/s`);
  });
  it("draws your side as a dashed outline", () => {
    expect(loadView(s).view.ghost).toEqual(["api"]);
  });
});
