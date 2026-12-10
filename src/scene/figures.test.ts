// The disk fleet and the time bars under the stage (GH-50): the picture agrees with the numbers.
import { describe, expect, it } from "vitest";
import { reliability, reliabilityMetrics } from "@/content/ddia-1e/ch01/scenes/reliability";
import { latency, latencyMetrics } from "@/content/ddia-1e/ch01/scenes/latency";
import { deadDisks } from "./primitives/fleet";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { maintainability, maintainabilityMetrics } from "@/content/ddia-1e/ch01/scenes/maintainability";
import { bindTimeline, needsKey, TimeBars } from "./TimeBars";

describe("disk fleet", () => {
  it("draws 10,000 disks, and each day kills a different one", () => {
    expect(reliabilityMetrics.disks).toBe(100 * 100);
    expect(reliability.entities.find((e) => e.id === "fleet")?.variant).toBe("fleet");
    expect(new Set(deadDisks.map(String)).size).toBe(deadDisks.length);
    expect(deadDisks.every(([i, j]) => i >= 0 && i < 100 && j >= 0 && j < 100)).toBe(true);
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
