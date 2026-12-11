import { describe, expect, it } from "vitest";
import type { Series } from "@/src/contracts";
import { busiestNode, clockLabel, errorLine, overRuns, p99Line, tracks } from "./timelineData";

const win = (atS: number, p99: number, err: number, util: number, lag?: number): Series["windows"][number] => ({
  atS,
  rps: 10,
  ops: { read: { count: 30, p99Ms: p99, errorRate: err }, write: { count: 10, p99Ms: p99 / 2, errorRate: 0 } },
  nodes: { app: util, db: util / 2 },
  ...(lag !== undefined ? { queueLagP99Ms: lag } : {}),
});
const series: Series = { windowS: 5, windows: [win(0, 20, 0, 0.3), win(5, 400, 0.1, 1.2), win(10, 30, 0, 0.4)] };

describe("timeline helpers", () => {
  it("reads the worst operation's p99 and the request-weighted error rate", () => {
    expect(p99Line(series)).toEqual([20, 400, 30]);
    expect(p99Line(series, "write")).toEqual([10, 200, 15]);
    expect(errorLine(series)[1]).toBeCloseTo(0.075, 9);
  });

  it("finds the busiest node and the runs over a target", () => {
    expect(busiestNode(series)).toBe("app");
    expect(overRuns([1, 5, 6, 1, 7], 4)).toEqual([[1, 2], [4, 4]]);
    expect(overRuns([1, 5], undefined)).toEqual([]);
  });

  it("takes targets from the checks and a ghost only when windows line up", () => {
    const t = tracks(series, { previous: series, checks: [{ id: "p", kind: "p99_below", ms: 200 }, { id: "e", kind: "error_rate_below", max: 0.01 }] });
    expect(t.map((x) => x.key)).toEqual(["p99", "errors", "util"]);
    expect(t[0].target).toBe(200);
    expect(t[1].target).toBe(1);
    expect(t[2]).toMatchObject({ target: 100, values: [30, 120, 40] });
    expect(t[0].ghost).toEqual([20, 400, 30]);
    expect(tracks(series, { previous: { ...series, windowS: 10 } })[0].ghost).toBeUndefined();
    // A check on one operation: the line follows that operation and keeps the target.
    const named = tracks(series, { checks: [{ id: "p", kind: "p99_below", op: "write", ms: 100 }] })[0];
    expect(named).toMatchObject({ label: "p99 of write", values: [10, 200, 15], target: 100 });
  });

  it("adds queue lag when the run has a queue", () => {
    const q: Series = { windowS: 5, windows: [win(0, 1, 0, 0.1, 3), win(5, 1, 0, 0.1, 90)] };
    expect(tracks(q).at(-1)).toMatchObject({ key: "lag", values: [3, 90] });
  });

  it("labels the clock from a start time", () => {
    expect(clockLabel(305)).toBe("5:05");
    expect(clockLabel(300, "09:00")).toBe("09:05");
    expect(clockLabel(305, "09:00")).toBe("09:05:05");
    expect(clockLabel(3600, "23:30")).toBe("00:30");
  });
});
