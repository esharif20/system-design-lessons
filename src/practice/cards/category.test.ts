import { expect, it } from "vitest";
import { loadPatterns } from "@/src/problems/load";
import { CATEGORY } from "./category";

it("has a short category for every pattern", () => {
  for (const p of loadPatterns()) {
    expect(CATEGORY[p.id], p.title).toBeTruthy();
    expect(CATEGORY[p.id].length, p.title).toBeLessThanOrEqual(12);
  }
});
