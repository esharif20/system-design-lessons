// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DesignGraph } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { gbpMonth } from "@/src/contracts/money";
import { billFor } from "@/src/sim/bill";
import { createHandler, type WorkerRequest } from "@/src/sim/worker";
import type { ScenarioApi } from "./api";
import type { ScenarioView } from "./view";

const run = vi.fn(async (_req: { kind: string }): Promise<unknown> => ({})); // eslint-disable-line @typescript-eslint/no-unused-vars
vi.mock("./simClient", () => ({ createSimClient: () => ({ run, dispose: () => {} }) }));
const { useAfterSubmit } = await import("./useAfterSubmit");

const graph: DesignGraph = { version: 1, nodes: [], edges: [] };
const grade = { code: {}, rubric: [] };
const api = { reveal: vi.fn(async () => ({ references: [{ id: "r1", rank: 1, graph }] })), grade: vi.fn(async () => grade) } as unknown as ScenarioApi;
const tc = { id: "t", label: "t", load: { rps: 1, durationS: 1, warmupS: 0, operations: [{ name: "read", share: 1, kind: "read" }] }, failures: [], invariants: [], seed: 1 };

beforeEach(() => {
  vi.clearAllMocks();
  run.mockImplementation(async () => ({}));
});

describe("useAfterSubmit", () => {
  it("grades a data-model scenario without running the simulator, which has no test case for it", async () => {
    const scenario = { id: "ddia-1e.2.x", grading: "model", testCases: [] } as unknown as ScenarioView;
    const { result } = renderHook(() => useAfterSubmit({ api, scenario, sessionId: "s1", graph, submitted: true }));
    await waitFor(() => expect(result.current.grade).toEqual(grade));
    expect(result.current.refs).toHaveLength(1);
    expect(result.current.error).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });

  it("runs a simulated scenario's references before grading", async () => {
    const scenario = { id: "ddia-1e.1.x", grading: "sim", testCases: [tc] } as unknown as ScenarioView;
    const { result } = renderHook(() => useAfterSubmit({ api, scenario, sessionId: "s1", graph, submitted: true }));
    await waitFor(() => expect(result.current.grade).toEqual(grade));
    expect(run).toHaveBeenCalledTimes(3); // mine and one reference, once each, then the comparison
    expect(result.current.mine).not.toBeNull();
  });

  it("shows each board the run that is graded, so a reference never reads above a limit it met", async () => {
    const scenario = loadScenario("slice.notifications.sale-email.mid");
    const best = [...scenario.referenceSolutions].sort((a, b) => b.rank - a.rank)[0];
    const handle = createHandler();
    run.mockImplementation(async (req) => handle(req as WorkerRequest));
    const own = { ...api, reveal: async () => ({ references: [best] }) } as unknown as ScenarioApi;
    const view = scenario as unknown as ScenarioView;
    const { result } = renderHook(() => useAfterSubmit({ api: own, scenario: view, sessionId: null, graph: best.graph, submitted: true }));
    await waitFor(() => expect(result.current.compare).not.toBeNull(), { timeout: 60_000 });
    const reference = result.current.refResults[best.id];
    expect(reference.samples).toBeUndefined();
    expect(reference.ops.send.p99Ms).toBeLessThan(50); // its limit; the middle of varied runs was 326 ms
    for (const r of [result.current.mine!, reference]) expect(r.invariants.filter((i) => !i.pass)).toEqual([]);
    // The cost beside each board is its itemised bill, to the pound, not the middle of runs at varied prices.
    for (const r of [result.current.mine!, reference]) expect(gbpMonth(r.monthlyCostUsd)).toBe(gbpMonth(billFor(best.graph, scenario.testCases[0]).totalUsd));
  }, 90_000);
});
