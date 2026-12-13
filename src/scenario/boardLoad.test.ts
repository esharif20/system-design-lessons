import { describe, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import { analyse } from "@/src/sim";
import { averageOf, peakOf } from "@/src/slices/patch";
import { boardLoad } from "./boardLoad";

describe("how busy each box on the board reads", () => {
  const n = loadScenario("slice.notifications.sale-email.mid");
  const graph = n.referenceSolutions.at(-1)!.graph;
  it("reads what a send waits for in the burst, and the work behind the queue spread out", () => {
    const u = boardLoad(graph, n.testCases);
    for (const id of ["gateway", "app", "bulk"]) expect(u[id].u).toBeGreaterThan(0.5);
    expect(u.log.u).toBeGreaterThan(0.2);
    expect(u.log.u).toBeLessThan(0.6); // the burst is over twice what it commits, but the queue holds it
    expect(Object.values(u).filter((x) => x.u >= 1)).toEqual([]); // the reference meets every check
  });
  it("leaves a case with no burst as it was", () => {
    const s = loadScenario("slice.url-shortener.redirect-storm.mid");
    const g = s.referenceSolutions.at(-1)!.graph;
    const top = [...s.testCases].sort((a, b) => b.load.rps - a.load.rps)[0];
    expect(boardLoad(g, s.testCases)).toEqual(Object.fromEntries(analyse(g, top).nodes.map((x) => [x.id, { u: x.utilisation, bottleneck: x.bottleneck }])));
  });
  it("holds a case at its peak and at its average", () => {
    const [tc] = n.testCases;
    const peak = tc.schedule![0].rps + 70; // the sends, and the rest at their own rate
    expect(peakOf(tc).load.rps).toBeCloseTo(peak);
    expect(averageOf(tc).load.rps).toBeCloseTo((peak * 10 + 200 * 80) / 90);
    const burst = { ...tc, schedule: undefined, load: { ...tc.load, burst: { atS: 0, durationS: 45, multiplier: 3 } } };
    expect([peakOf(burst).load.rps, averageOf(burst).load.rps].map(Math.round)).toEqual([600, 400]);
  });
});
