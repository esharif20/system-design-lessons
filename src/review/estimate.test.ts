import { describe, expect, it } from "vitest";
import { scenarioHidden } from "./__fixtures__/scenario";
import { checkEstimates, verdictFor } from "./estimate";

describe("checkEstimates", () => {
  it("gives verdicts at and around the band edges", () => {
    const band = { low: 10, high: 20 };
    expect([9.99, 10, 20, 20.01].map((v) => verdictFor(v, band))).toEqual(["too_low", "ok", "ok", "too_high"]);
  });

  it("returns verdicts only, never band numbers, and ignores ids it doesn't know", () => {
    const res = checkEstimates(scenarioHidden, { peak_rps: 5_000, storage_gb: 4, made_up: 1 });
    expect(res).toEqual({ results: [{ id: "peak_rps", verdict: "too_high" }, { id: "storage_gb", verdict: "ok" }] });
    const json = JSON.stringify(res);
    for (const b of scenarioHidden.estimateBands) {
      expect(json).not.toContain(String(b.low));
      expect(json).not.toContain(String(b.high));
    }
  });
});
