import { describe, expect, it } from "vitest";
import { showApproaches } from "./showApproaches";

describe("showApproaches", () => {
  it("stays hidden after a failed run or before any run, until asked", () => {
    expect(showApproaches(false, false)).toBe(false);
    expect(showApproaches(undefined, false)).toBe(false);
  });
  it("opens once the design passes, or when the learner asks", () => {
    expect(showApproaches(true, false)).toBe(true);
    expect(showApproaches(false, true)).toBe(true);
  });
});
