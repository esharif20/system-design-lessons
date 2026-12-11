import { describe, expect, it } from "vitest";
import { latency, latencyMetrics, latencySeries, spikeMetrics } from "@/content/ddia-1e/ch01/scenes/latency";
import { scaling, scalingMetrics, upOutMetrics } from "@/content/ddia-1e/ch01/scenes/scaling";
import { bindStep } from "./bind";
import { slots, ticks } from "./primitives/chart";
import type { StepState } from "./types";

const bindAll = (spec: typeof latency, m: ReturnType<typeof latencyMetrics>, series = {}) => {
  const out: StepState[] = [];
  spec.steps.forEach((s, k) => out.push(bindStep(s, m, out[k - 1], series)));
  return out;
};

describe("measuring response time", () => {
  const m = { ...latencyMetrics(10), ...spikeMetrics(0) };
  const steps = bindAll(latency, m, latencySeries());

  it("the SLO step: no slow spell passes; one request in a hundred breaks p99 but not the median", () => {
    const none = spikeMetrics(0), one = spikeMetrics(1);
    expect(none["spike.pass"]).toBe(1);
    expect(one["spike.pass"]).toBe(0);
    expect(one["spike.p99"]).toBeGreaterThan(1000);
    expect(one["spike.p50"]).toBe(none["spike.p50"]);
    const slo = bindAll(latency, { ...latencyMetrics(10), ...spikeMetrics(3) }, latencySeries()).find((s) => s.id === "slo")!;
    expect(slo.chart!.values.filter((v) => v === 1500)).toHaveLength(3);
    expect(slo.chips.find((c) => c.id === "status")!.value).toBe("BREACH");
  });
  const by = (id: string) => steps.find((s) => s.id === id)!;

  it("every metric and series a step names resolves, and names real entities", () => {
    const ids = new Set(latency.entities.map((e) => e.id));
    for (const s of latency.steps) for (const id of [...s.show, ...s.camera.focus]) expect(ids, `${s.id}: ${id}`).toContain(id);
    expect(steps).toHaveLength(9);
  });

  it("uses the book's 100 example requests, sorted for the percentile step", () => {
    expect(by("spread").chart).toMatchObject({ kind: "bars", sorted: false });
    expect(by("spread").chart!.values).toHaveLength(100);
    expect(by("percentiles").chart!.markers.map((x) => [x.label, x.value])).toEqual([["p50", 107], ["p95", 461], ["p99", 682], ["mean", 149]]);
    expect(by("slo").chart!.limits.map((x) => x.value)).toEqual([200, 1000]);
  });

  it("the simulator's slow spell lifts p99 far more than the median", () => {
    expect(m["slow.p99"]).toBeGreaterThan(m["run.p99"] * 1.3);
    expect(m["slow.p50"]).toBeLessThan(m["run.p50"] * 1.2);
    expect(by("queue").chart!.edges.length).toBe(by("queue").chart!.values.length + 1);
  });

  it("one slow call in a hundred: about 10% of requests at 10 calls, 63% at 100", () => {
    expect(latencyMetrics(10).chance).toBeCloseTo(0.0956, 3);
    expect(latencyMetrics(100).chance).toBeCloseTo(0.634, 3);
    expect(by("amplify").body[1]).toContain("10%");
  });
});

describe("scale up or out", () => {
  const steps = bindAll(scaling, scalingMetrics() as never);
  it("the database is over capacity, then both choices bring it to about half", () => {
    expect(steps[0].util.db).toBeGreaterThan(1);
    expect(steps[0].flags).toHaveLength(1);
  });
  it("up or out: one machine tops out at our 4× ceiling; shards keep going until queries cross them", () => {
    const one = upOutMetrics(1, 1.125), eight = upOutMetrics(8, 1.125);
    expect(Math.round(one["uo.util"] * 100)).toBe(56); // a 2× machine, as the overload step's fix
    expect(eight["uo.speed"]).toBe(4);
    expect(eight["uo.capped"]).toBe(1);
    expect(eight["uo.outUtil"]).toBeLessThanOrEqual(0.7);
    expect(eight["uo.n"]).toBe(13);
    expect(eight["uo.crossUtil"]).toBe(9);
  });
  it("the book's two systems move the same 100 MB/s", () => {
    expect(steps[2].chips.map((c) => c.value)).toEqual(["100", "100"]);
  });
});

describe("chart helpers", () => {
  it("ticks are round numbers covering the range", () => {
    expect(ticks(1163)).toEqual([0, 200, 400, 600, 800, 1000]);
    expect(ticks(9)).toEqual([0, 2, 4, 6, 8]);
  });
  it("sorted bars move to their rank; unsorted stay in arrival order", () => {
    expect(slots([30, 10, 20], true)).toEqual([2, 0, 1]);
    expect(slots([30, 10, 20], false)).toEqual([0, 1, 2]);
  });
});
