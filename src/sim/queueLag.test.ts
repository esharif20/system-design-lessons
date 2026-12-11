// queue_lag_below: judged on SimResult.queueLagMs.p99Ms by every engine path.
import { describe, expect, it } from "vitest";
import { TestCase } from "@/src/contracts";
import { load, mmc, withQueue } from "./__fixtures__/graphs";
import { analyse, monteCarlo, simulate } from "./index";

const lagCase = (ms: number) => TestCase.parse({ ...load(80, 60, 5), invariants: [{ id: "lag", kind: "queue_lag_below", ms }] });

describe("queue_lag_below", () => {
  it("passes and fails on the queue's p99 lag in simulate, analyse and monteCarlo", () => {
    // One consumer at 20 ms per message, 80 a second: 160% busy, so the backlog grows all run.
    for (const r of [simulate(withQueue(1), lagCase(500)), analyse(withQueue(1), lagCase(500)), monteCarlo(withQueue(1), lagCase(500), { runs: 3, maxRequests: 2000 })]) {
      const inv = r.invariants[0];
      expect(inv, r.method).toMatchObject({ id: "lag", pass: false, threshold: 500, label: "queue lag p99 below 500 ms" });
      expect(inv.actual).toBe(r.queueLagMs!.p99Ms);
    }
    const easy = simulate(withQueue(4), lagCase(500)).invariants[0];
    expect(easy.pass).toBe(true);
    expect(easy.actual).toBeLessThan(500);
  });

  it("passes a design with no queue, and says so", () => {
    const r = simulate(mmc(2, 5), lagCase(100));
    expect(r.queueLagMs).toBeUndefined();
    expect(r.invariants[0]).toMatchObject({ pass: true, actual: 0, label: "queue lag p99 below 100 ms (no queue in this design)" });
  });
});
