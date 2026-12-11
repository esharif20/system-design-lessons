// Ticketing's waiting-room pair: on boards that let every hold through, B (a waiting room) loses
// while the primary keeps up and wins once hold attempts outrun it; on the board that has one, B is
// already there. The flip sits near what one primary commits (about 4,000 writes a second).
import { describe, expect, it } from "vitest";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { analyse } from "@/src/sim";
import { simulate } from "@/src/sim/des";
import { duel } from "./sweep";

const s = loadScenario("slice.ticketing.event-page.senior");
const ref = (id: string) => s.referenceSolutions.find((r) => r.id === id)!.graph;
const pair = s.pairs.find((p) => p.id === "waiting-room")!;
const run = { simulate: async (g: DesignGraph, tc: TestCase, maxRequests: number) => simulate(g, tc, { maxRequests }), analyse: async (g: DesignGraph, tc: TestCase) => analyse(g, tc) };

describe("ticketing: a waiting room against letting everyone through", () => {
  it.each(["cached", "replicas"])("on the %s board, A wins at low rates and B wins above the primary's limit", async (id) => {
    const { patched, duel: d } = await duel(ref(id), pair, s.testCases, run);
    expect(patched.ok).toBe(true);
    const pts = d!.sweep!.points;
    expect(pts[0].winner).not.toBe("b"); // a room nobody queues in only costs a little more, or as much
    expect(pts.at(-1)!.winner).toBe("b");
    const flip = d!.sweep!.flip!;
    expect(flip.winner).toBe("b");
    // The primary commits about 4,000 holds a second (hidden.json arithmetic).
    expect(flip.above).toBeGreaterThanOrEqual(2000);
    expect(flip.above).toBeLessThanOrEqual(5000);
    // At the slice's own rate (12,500 holds a second) the room wins.
    expect(d!.sweep!.now).toBeGreaterThan(flip.above);
  }, 60_000);
  it("is B already on the waiting-room board", async () => {
    const { patched } = await duel(ref("waiting-room"), pair, s.testCases, run);
    expect(!patched.ok && patched.why).toMatch(/already has a rate limiter/);
  });
});
