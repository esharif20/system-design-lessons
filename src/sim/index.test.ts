import { describe, expect, it } from "vitest";
import { gateCase, mmc } from "./__fixtures__/graphs";
import engine, { analyse, compareDesigns, monteCarlo, simEngine, simulate } from "./index";

describe("SimEngine", () => {
  it("exposes the four entry points", () => {
    expect(simEngine).toBe(engine);
    expect(engine.analyse(mmc(1, 10), gateCase())).toEqual(analyse(mmc(1, 10), gateCase()));
    expect(engine.simulate(mmc(1, 10), gateCase(), { seed: 4, maxRequests: 1000 })).toEqual(simulate(mmc(1, 10), gateCase(), { seed: 4, maxRequests: 1000 }));
    expect(engine.monteCarlo(mmc(1, 10), gateCase(), { runs: 2, maxRequests: 500 })).toEqual(monteCarlo(mmc(1, 10), gateCase(), { runs: 2, maxRequests: 500 }));
    expect(typeof compareDesigns).toBe("function");
  });
  it("accepts unparsed input and fills defaults", () => {
    const raw = {
      version: 1,
      nodes: [{ id: "c", type: "client", profile: "browser" }, { id: "app", type: "app_server", profile: "generic", params: { serviceMs: 10 } }],
      edges: [{ id: "e", from: "c", to: "app", protocol: "inproc" }],
    };
    const tc = { id: "t", label: "t", seed: 1, load: { rps: 80, durationS: 100, operations: [{ name: "read", share: 1, kind: "read" }] } };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(engine.analyse(raw as any, tc as any).ops.read.meanMs).toBeCloseTo(50, 1);
  });
});
