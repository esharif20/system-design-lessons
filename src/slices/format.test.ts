import { expect, it } from "vitest";
import { gbpMonth } from "./format";

it("rounds to whole pounds with thousands separators", () => {
  expect(gbpMonth(4000)).toBe("£3,065");
});
