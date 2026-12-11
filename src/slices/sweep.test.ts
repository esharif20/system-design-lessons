import { describe, expect, it } from "vitest";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { simulate } from "@/src/sim/des";
import { duel, flipPoint, points, winner, type SweepPoint } from "./sweep";

const s = loadScenario("slice.video-streaming.play-position.mid");
const ref = (id: string) => s.referenceSolutions.find((r) => r.id === id)!.graph;
const pair = s.pairs.find((p) => p.id === "log-or-direct")!;
let runs = 0;
const run = async (g: DesignGraph, tc: TestCase, maxRequests: number) => (runs++, simulate(g, tc, { maxRequests }));

describe("winner", () => {
  it("is more checks met, then the cheaper, with a near tie", () => {
    const x = (met: number, costUsd: number) => ({ met, total: 3, costUsd, p99Ms: 1 });
    expect(winner(x(3, 900), x(2, 100))).toBe("a");
    expect(winner(x(3, 900), x(3, 100))).toBe("b");
    expect(winner(x(3, 100), x(3, 101))).toBe("tie");
  });
});

describe("flip point", () => {
  const p = (x: number, w: "a" | "b" | "tie"): SweepPoint => ({ x, winner: w, a: { met: 0, total: 0, costUsd: 0, p99Ms: 0 }, b: { met: 0, total: 0, costUsd: 0, p99Ms: 0 } });
  it("is the last point before B wins for good, refined at the midpoint (B there: the lower end; A there: the midpoint)", async () => {
    expect(await flipPoint([p(1, "a"), p(2, "a"), p(3, "b"), p(4, "b")], async () => "b")).toEqual({ winner: "b", above: 2 });
    expect(await flipPoint([p(1, "a"), p(2, "a"), p(3, "b"), p(4, "b")], async () => "a")).toEqual({ winner: "b", above: 2.5 });
    expect(await flipPoint([p(1, "a"), p(2, "a")], async () => "a")).toBeNull();
    expect(await flipPoint([p(1, "b"), p(2, "b")], async () => "b")).toBeNull();
  });
  it("spaces points evenly at two significant figures", () => expect(points(1000, 25000, 4)).toEqual([1000, 9000, 17000, 25000]));
});

describe("A against B on the learner's board", () => {
  it("one database: B wins above the store's comfortable rate, on the same seeds", async () => {
    runs = 0;
    const { patched, duel: d } = await duel(ref("one-database"), pair, s.testCases, run);
    expect(patched.ok).toBe(true);
    expect(d!.cases.map((c) => c.winner)).toEqual(s.testCases.map(() => "b"));
    const flip = d!.sweep!.flip!;
    expect(flip.winner).toBe("b");
    expect(flip.above).toBeGreaterThan(1000);
    expect(flip.above).toBeLessThan(10000);
    expect(d!.sweep!.now).toBe(10000);
    expect(runs).toBe(s.testCases.length * 2 + pair.sweep!.steps * 2 + 2); // the cost said in the plan
  }, 60_000);
  it("eight shards: A stays cheaper across the range, so there is no flip", async () => {
    const { duel: d } = await duel(ref("sharded-database"), pair, s.testCases, run);
    expect(d!.sweep!.points.every((p) => p.winner === "a")).toBe(true);
    expect(d!.sweep!.flip).toBeNull();
  }, 60_000);
});
