// Steady runs (no schedule) must stay byte-identical when the timeline is added (GH-96). The
// hashes were recorded from the engine before the schedule and series existed.
import { describe, expect, it } from "vitest";
import { cyrb53 } from "@/src/contracts";
import { cacheAside, load, mmc, readThrough, withQueue } from "./__fixtures__/graphs";
import { analyse, monteCarlo, simulate } from "./index";

const cases = () => {
  const plain = load(80, 300, 30);
  const burst = load(50, 200, 20, { burst: { atS: 60, durationS: 30, multiplier: 3 } });
  const failing = load(60, 200, 20, { failures: [{ nodeId: "db", atS: 50, durationS: 20, kind: "down" }, { nodeId: "app", atS: 120, durationS: 30, kind: "slow", factor: 3 }] });
  const scaled = load(400, 2000, 100);
  return [
    ["mmc", mmc(1, 10), plain],
    ["mmc-scaled", mmc(4, 5), scaled],
    ["read-through", readThrough(0.8), burst],
    ["cache-aside", cacheAside(0.9), failing],
    ["queue", withQueue(2), plain],
  ] as const;
};

const h = (x: unknown) => cyrb53(JSON.stringify(x));

describe("steady runs are unchanged", () => {
  it("simulate, analyse and monteCarlo give the recorded results", () => {
    const got: Record<string, string> = {};
    for (const [name, g, tc] of cases()) {
      got[`sim:${name}`] = h(simulate(g, tc, { maxRequests: 30_000 }));
      got[`ana:${name}`] = h(analyse(g, tc));
    }
    got["mc:read-through"] = h(monteCarlo(readThrough(0.8), load(50, 100, 10), { runs: 5, maxRequests: 3_000 }));
    expect(got).toEqual(RECORDED);
  });
});

const RECORDED: Record<string, string> = {
  "ana:cache-aside": "0d9103bdc76e81",
  "ana:mmc": "06f7af26c33734",
  "ana:mmc-scaled": "0ea55a14d23e89",
  "ana:queue": "0f1201e8649408",
  "ana:read-through": "0987baaa46788c",
  "mc:read-through": "19e9f10d4efced",
  "sim:cache-aside": "192ae37411988f",
  "sim:mmc": "021006a3742737",
  "sim:mmc-scaled": "07edc5870d0e40",
  "sim:queue": "18fed4d5e6e4a4",
  "sim:read-through": "0f02632947e112",
};
