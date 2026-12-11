import { expect, it } from "vitest";
import type { LsmCounters } from "./lsm";
import { checkLsm } from "./lsmGrade";

// Neon labs review #2: a check says the number it read against its limit, not only pass or fail.
it("reports each counted check's value against its limit", () => {
  const k = { writeAmp: 47.71, spaceAmp: 2.05 } as LsmCounters;
  const v = checkLsm([{ id: "wa", label: "WA", metric: "writeAmp", max: 10 }, { id: "sa", label: "SA", metric: "spaceAmp", max: 1.5 }] as never, k);
  expect(v.map((x) => [x.passed, x.actual])).toEqual([[false, "47.7 / 10"], [false, "2.05 / 1.5"]]);
});
