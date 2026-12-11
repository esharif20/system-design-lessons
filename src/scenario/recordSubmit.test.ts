import { describe, expect, it, vi } from "vitest";
import type { DataModel, DesignGraph } from "@/src/contracts";
import { recordSubmitted } from "./recordSubmit";

const graph = { version: 1, nodes: [], edges: [] } as unknown as DesignGraph;
const model = { stores: [{ id: "db", kind: "relational" }], entities: [], relationships: [] } as unknown as DataModel;
const deps = () => ({ sim: vi.fn(), attempt: vi.fn(), check: vi.fn(async () => ({ requirements: [{ id: "a", check: "", pass: true, critique: "" }, { id: "b", check: "", pass: false, critique: "" }], onSubmit: [] })) });

describe("recording a submitted capstone (GH-89 §3)", () => {
  it("records a model capstone with its variant seed and the counted verdict", async () => {
    const d = deps();
    await recordSubmitted({ id: "ddia-1e.2.profile-store@5", grading: "model", testCases: [], variant: { baseId: "ddia-1e.2.profile-store", seed: 5, count: 9 } }, graph, model, d);
    expect(d.check).toHaveBeenCalledWith("ddia-1e.2.profile-store@5", model);
    expect(d.attempt).toHaveBeenCalledWith("ddia-1e.2.profile-store", 5, false);
    expect(d.sim).not.toHaveBeenCalled();
  });
  it("records a failed model attempt when there is no model to count", async () => {
    const d = deps();
    await recordSubmitted({ id: "ddia-1e.2.graph-or-not", grading: "model", testCases: [] }, graph, null, d);
    expect(d.check).not.toHaveBeenCalled();
    expect(d.attempt).toHaveBeenCalledWith("ddia-1e.2.graph-or-not", 1, false);
  });
  it("runs sim capstones through the simulator with the base id and seed", async () => {
    const d = deps();
    await recordSubmitted({ id: "ddia-1e.1.home-timeline@3", grading: "sim", testCases: [], variant: { baseId: "ddia-1e.1.home-timeline", seed: 3, count: 27 } }, graph, null, d);
    expect(d.sim).toHaveBeenCalledWith(expect.objectContaining({ id: "ddia-1e.1.home-timeline" }), graph, 3);
  });
  it("records nothing when the count cannot be had", async () => {
    const d = deps();
    d.check.mockRejectedValueOnce(new Error("offline"));
    await recordSubmitted({ id: "ddia-1e.2.graph-or-not", grading: "model", testCases: [] }, graph, model, d);
    expect(d.attempt).not.toHaveBeenCalled();
  });
});
