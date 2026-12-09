import { describe, expect, it, vi } from "vitest";
import { gateCase, mmc } from "./__fixtures__/graphs";
import { engine } from "./index";
import { createHandler } from "./worker";

describe("worker handler", () => {
  it("runs each kind and caches by resultKey", () => {
    const spy = { ...engine, simulate: vi.fn(engine.simulate) };
    const handle = createHandler(spy);
    const msg = { kind: "simulate" as const, graph: mmc(1, 10), testCase: gateCase(), opts: { maxRequests: 1000 } };
    const a = handle(msg);
    const b = handle({ ...msg, graph: { ...msg.graph, nodes: [...msg.graph.nodes].reverse() } }); // same design
    expect(b).toBe(a);
    expect(spy.simulate).toHaveBeenCalledTimes(1);
    handle({ ...msg, opts: { seed: 2, maxRequests: 1000 } });
    expect(spy.simulate).toHaveBeenCalledTimes(2);
    expect(handle({ kind: "analyse", graph: mmc(1, 10), testCase: gateCase() })).toMatchObject({ method: "analytical" });
    expect(handle({ kind: "monte_carlo", graph: mmc(1, 10), testCase: gateCase(), opts: { runs: 2, maxRequests: 200 } })).toMatchObject({ method: "monte_carlo" });
    expect(handle({ kind: "compare", graph: [{ id: "x", graph: mmc(1, 10) }, { id: "y", graph: mmc(2, 10) }], testCase: gateCase(), opts: { runs: 2 } })).toHaveProperty("wins");
  });
  it("returns errors instead of throwing", () => {
    const handle = createHandler();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(handle({ kind: "analyse", graph: { version: 2 } as any, testCase: gateCase() })).toHaveProperty("error");
  });
});
