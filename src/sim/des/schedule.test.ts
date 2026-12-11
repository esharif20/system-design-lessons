import { describe, expect, it } from "vitest";
import { TestCase } from "@/src/contracts";
import { load, mmc, withQueue } from "../__fixtures__/graphs";
import { stream } from "../rng";
import { analyse, monteCarlo } from "../index";
import { buildTimeline, nextScheduled, windowFor } from "./schedule";
import { simulate } from "./index";

const twoOps = (schedule: TestCase["schedule"], rps = 20, durationS = 600) =>
  TestCase.parse({
    id: "tl",
    label: "timeline",
    seed: 3,
    schedule,
    load: {
      rps,
      durationS,
      operations: [
        { name: "read", share: 0.75, kind: "read" },
        { name: "write", share: 0.25, kind: "read" },
      ],
    },
  });

describe("buildTimeline", () => {
  it("counts the expected arrivals of steps, ramps and per-op segments", () => {
    // 600 s at 20/s = 12000; the step adds 60 s x 180/s; the read ramp 0..15/s over 100 s is 750, not 1500.
    const tl = buildTimeline(twoOps([{ atS: 100, durationS: 60, rps: 200 }, { atS: 300, durationS: 100, rps: 0, toRps: 15, op: "read" }]), 1);
    expect(tl.expected).toBeCloseTo(12000 + 60 * 180 - 750, 3);
  });

  it("warns about an unknown operation and ignores that step", () => {
    const tl = buildTimeline(twoOps([{ atS: 0, durationS: 10, rps: 5, op: "nope" }]), 1);
    expect(tl.warnings).toEqual(["ignored schedule step: unknown operation nope"]);
    expect(tl.expected).toBeCloseTo(12000, 6);
  });

  it("draws no arrivals in a piece whose rate is zero", () => {
    const tl = buildTimeline(twoOps([{ atS: 0, durationS: 100, rps: 0 }]), 1);
    const t = nextScheduled(tl.pieces, 0, stream(1, "a"), stream(1, "b"), { i: 0 });
    expect(t).toBeGreaterThanOrEqual(100_000);
  });

  it("picks round window widths", () => {
    expect(windowFor(60)).toBe(1);
    expect(windowFor(600)).toBe(5);
    expect(windowFor(3600)).toBe(30);
  });
});

describe("simulate with a schedule", () => {
  it("puts a spike in the right windows of the series and saturates the node there", () => {
    // 10 ms service, one server: 20/s is 20% busy, the 9:05-style spike to 150/s is 150%.
    const tc = twoOps([{ atS: 300, durationS: 30, rps: 150 }]);
    const r = simulate(mmc(1, 10), tc);
    const s = r.series!;
    expect(s.windowS).toBe(5);
    expect(s.windows).toHaveLength(120);
    const w = (atS: number) => s.windows.find((x) => x.atS === atS)!;
    expect(w(200).rps).toBeGreaterThan(10);
    expect(w(200).rps).toBeLessThan(30);
    expect(w(310).rps).toBeGreaterThan(120);
    expect(w(310).nodes.app).toBeGreaterThan(0.95);
    expect(w(200).nodes.app).toBeLessThan(0.35);
    // The backlog built in the spike shows in p99 of the windows that arrived during it.
    expect(w(325).ops.read.p99Ms).toBeGreaterThan(10 * w(200).ops.read.p99Ms);
    // Shares hold during a total-rate step.
    const reads = s.windows.slice(60, 66).reduce((t, x) => t + x.ops.read.count, 0);
    const writes = s.windows.slice(60, 66).reduce((t, x) => t + x.ops.write.count, 0);
    expect(reads / (reads + writes)).toBeGreaterThan(0.7);
    expect(reads / (reads + writes)).toBeLessThan(0.8);
  });

  it("follows a per-operation ramp", () => {
    const tc = twoOps([{ atS: 0, durationS: 600, rps: 0, toRps: 100, op: "write" }]);
    const s = simulate(mmc(8, 1), tc).series!;
    const first = s.windows.slice(0, 10).reduce((t, x) => t + x.ops.write.count, 0);
    const last = s.windows.slice(-10).reduce((t, x) => t + x.ops.write.count, 0);
    expect(last).toBeGreaterThan(10 * first);
    expect(s.windows.at(-1)!.ops.read.count).toBeGreaterThan(50); // reads stay steady at 15/s
  });

  it("is deterministic and keeps the request budget, with windows on the test case's clock", () => {
    const tc = twoOps([{ atS: 300, durationS: 30, rps: 150 }], 200, 600);
    const a = simulate(mmc(4, 1), tc, { maxRequests: 20_000 });
    expect(a).toEqual(simulate(mmc(4, 1), tc, { maxRequests: 20_000 }));
    expect(a.scaledDurationS).toBeDefined();
    const total = a.series!.windows.reduce((t, w) => t + w.ops.read.count + w.ops.write.count, 0);
    expect(total).toBeLessThanOrEqual(20_000);
    expect(a.series!.windows.at(-1)!.atS).toBe(595);
  });

  it("reports queue lag per window", () => {
    const tc = twoOps([{ atS: 200, durationS: 60, rps: 120 }]);
    const s = simulate(withQueue(1), { ...tc, load: { ...tc.load, operations: [{ name: "read", share: 1, kind: "read" }] } }).series!;
    const at = (t: number) => s.windows.find((w) => w.atS === t)!;
    expect(at(250).queueLagP99Ms!).toBeGreaterThan(5 * at(100).queueLagP99Ms!);
  });

  it("gives a series on a steady run only when asked, and never from monteCarlo", () => {
    const tc = load(50, 120, 0);
    expect(simulate(mmc(2, 5), tc).series).toBeUndefined();
    expect(simulate(mmc(2, 5), tc, { series: true }).series!.windows).toHaveLength(120);
    expect(simulate(mmc(2, 5), twoOps([{ atS: 0, durationS: 10, rps: 5 }]), { series: false }).series).toBeUndefined();
    expect(monteCarlo(mmc(2, 5), twoOps([{ atS: 0, durationS: 10, rps: 5 }], 20, 60), { runs: 2, maxRequests: 2000 }).series).toBeUndefined();
  });

  it("asking for a series leaves the totals unchanged", () => {
    const tc = load(50, 120, 10);
    const withSeries: Partial<ReturnType<typeof simulate>> = simulate(mmc(2, 5), tc, { series: true });
    delete withSeries.series;
    expect(withSeries).toEqual(simulate(mmc(2, 5), tc));
  });

  it("analyse says it ignores the schedule", () => {
    expect(analyse(mmc(2, 5), twoOps([{ atS: 0, durationS: 10, rps: 5 }])).warnings).toContain(
      "analytical layer uses the steady rate, not the schedule: run the simulation for the timeline",
    );
  });
});
