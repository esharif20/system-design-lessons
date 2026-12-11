// The disk fleet and the time bars under the stage (GH-50): the picture agrees with the numbers.
import { describe, expect, it } from "vitest";
import { fleetMetrics, reliability } from "@/content/ddia-1e/ch01/scenes/reliability";
import { TONES } from "./tones";
import { latency, latencyMetrics } from "@/content/ddia-1e/ch01/scenes/latency";
import { FleetGrid, fleetClock, LABEL_DY, LABEL_PX, MAX_BAYS, soFarLabel, SUB_DY, SUB_PX, TICKS, tickLabel } from "./primitives/fleet";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { maintainability, maintainabilityMetrics } from "@/content/ddia-1e/ch01/scenes/maintainability";
import { bindTimeline, needsKey, TimeBars } from "./TimeBars";

describe("disk fleet", () => {
  it("a rack of bays whose clock follows disks / MTTF", () => {
    expect(reliability.entities.find((e) => e.id === "fleet")?.variant).toBe("fleet");
    const m = fleetMetrics(10_000);
    expect(Math.round(m["fleet.perDay.30"])).toBe(1); // the book's "about one a day"
    const day = fleetClock({ disks: 10_000, perDay: m["fleet.perDay.30"] });
    expect(day.unit).toBe("Day");
    expect(day.bays).toBe(MAX_BAYS);
    expect(day.perBay).toBe(100);
    // Deaths per tick are whole and add up to the rate over the loop.
    expect(day.deaths.reduce((a, b) => a + b, 0)).toBe(Math.floor(day.perTick * TICKS));
  });

  it("a small fleet ticks in years and draws one bay per disk; a huge one dies many a day", () => {
    const small = fleetClock({ disks: 10, perDay: fleetMetrics(10)["fleet.perDay.30"] });
    expect(small.unit).toBe("Year");
    expect(small.bays).toBe(10);
    expect(small.perBay).toBe(1);
    const huge = fleetClock({ disks: 100_000, perDay: fleetMetrics(100_000)["fleet.perDay.10"] });
    expect(huge.unit).toBe("Day");
    expect(huge.deaths[0]).toBeGreaterThanOrEqual(27);
    expect(huge.dead[0].length).toBeLessThanOrEqual(12);
  });

  it("a bay never dies twice within one loop", () => {
    const c = fleetClock({ disks: 10_000, perDay: fleetMetrics(10_000)["fleet.perDay.10"] });
    const all = c.dead.flat();
    expect(new Set(all).size).toBe(all.length);
  });

  it("renders the rack, and rests on the first death under reduced motion", () => {
    const html = renderToStaticMarkup(createElement("svg", null, createElement(FleetGrid, { x: 0, y: 0, w: 4, d: 4, h: 1, faces: TONES.storage, still: true, fleet: { disks: 10_000, perDay: 1 } })));
    expect(html.match(/data-bay=/g)).toHaveLength(100);
    expect(html).toContain("data-led=\"dead\"");
    expect(html).not.toContain("<animate");
  });
});

describe("time bars", () => {
  const amplify = latency.steps.find((s) => s.id === "amplify")!.timeline!;

  it("draws one bar per call up to seven, and the reply waits for the longest shown", () => {
    const three = bindTimeline(amplify, latencyMetrics(3));
    expect(three.rows.map((r) => r.total)).toEqual([76, 90, 143]);
    expect(three.slowest).toBe(143);
    const hundred = bindTimeline(amplify, latencyMetrics(100));
    expect(hundred.rows).toHaveLength(8);
    expect(hundred.rows.at(-1)?.label).toBe("and 93 more calls");
    expect(hundred.slowest).toBe(487);
  });

  it("service time is the app's work plus the backend's, as the step says", () => {
    const m = latencyMetrics(1);
    const parts = bindTimeline(latency.steps.find((s) => s.id === "parts")!.timeline!, m);
    expect(parts.rows[1].total).toBe(m["svc.total"]);
    expect(parts.rows[2].total).toBe(m["run.p99"]);
  });
});

describe("time bars on a phone", () => {
  const rows = (scene: typeof latency, id: string, m: Record<string, number>) => {
    const spec = scene.steps.find((s) => s.id === id)!.timeline!;
    const bound = bindTimeline(spec, m);
    return { spec, rows: bound.rows, keyed: bound.rows.map((r) => needsKey(r, bound.longest)) };
  };

  it("never splits a word", () => {
    const css = readFileSync("src/scene/timebars.css", "utf8");
    expect(css).not.toMatch(/overflow-wrap:\s*anywhere|word-break:\s*break/);
  });

  it("keys the rows whose segments are too narrow for their words", () => {
    // Scalability step 10 ("wait" in a sliver) and Maintainability step 1 (seven slices).
    expect(rows(latency, "parts", latencyMetrics(1)).keyed).toContain(true);
    expect(rows(maintainability, "after", maintainabilityMetrics).keyed).toEqual([false, true]);
  });

  it("names every segment of a keyed row under its bar", () => {
    const { spec, rows: bound, keyed } = rows(maintainability, "after", maintainabilityMetrics);
    const html = renderToStaticMarkup(createElement(TimeBars, { spec, metrics: maintainabilityMetrics }));
    const key = html.split('class="scn-time-key"')[1];
    for (const seg of bound[keyed.indexOf(true)].segs) expect(key).toContain(seg.text);
  });
});

describe("disk fleet clock line", () => {
  it("sits above the rack's back corner, clear of the bays", () => {
    expect(LABEL_DY + LABEL_PX / 2).toBeLessThan(0);
    expect(SUB_DY + SUB_PX / 2).toBeLessThan(0);
    const html = renderToStaticMarkup(createElement("svg", null, createElement(FleetGrid, { x: 0, y: 0, w: 4, d: 4, h: 1, faces: TONES.storage, still: true, fleet: { disks: 10_000, perDay: 1 } })));
    const top = Math.min(...[...html.matchAll(/<path d="M([-\d.]+) ([-\d.]+)/g)].map((m) => +m[2]));
    const ys = [...html.matchAll(/<text[^>]*\by="([-\d.]+)"/g)].map((m) => +m[1]);
    expect(Math.max(...ys)).toBeLessThan(top);
    expect(tickLabel("Day", 0, 1)).toBe("Day 1 · 1 dies");
    expect(soFarLabel(1234)).toBe("1,234 so far");
  });
});

describe("cell text", () => {
  it("leaves a margin in its cell, so neighbouring long values never touch", async () => {
    const { cellFont } = await import("./primitives/cells");
    for (const t of ["178.36", "28.18", "SUM", "handkerchief"]) expect(cellFont(t) * 0.58 * t.length).toBeLessThanOrEqual(24 * 0.8);
  });
});
