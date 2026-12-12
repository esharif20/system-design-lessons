// GH-101, GH-116: search autocomplete keeps each size's numbers in step in what the learner reads. What
// the designs do at each size is in fullDesign.c.test.ts.
import { gbpMonth } from "@/src/contracts/money";
import { describe, expect, it, vi } from "vitest";
import { variantId } from "@/src/scenario/variants/core";
import { loadScenario } from "./index";
import { sliceId } from "./slices";

vi.mock("server-only", () => ({}));
const { loadHidden } = await import("./hidden");

const product = "search-autocomplete";
const slice = "prefix-surge";
const at = (size: number) => loadScenario(variantId(sliceId(product, slice, "mid"), size));

describe("search autocomplete", () => {
  it("keeps each size's numbers in step in what the learner reads", () => {
    for (const size of [1, 2, 3]) {
      const s = at(size);
      const hidden = loadHidden(variantId(sliceId(product, slice, "staff"), size));
      const rps = s.testCases[0].load.rps.toLocaleString("en-GB");
      expect(s.simScale!.noteMd).toContain(rps);
      for (const tc of s.testCases) expect(tc.label).toContain(`${rps} requests a second`);
      expect(hidden.facts.find((f) => f.id === "f_peak")!.answer).toContain((s.testCases[0].load.rps * 10).toLocaleString("en-GB"));
      const cost = s.testCases[0].invariants.find((i) => i.kind === "monthly_cost_below")!;
      expect(hidden.facts.find((f) => f.id === "f_cost")!.answer).toContain(gbpMonth(cost.kind === "monthly_cost_below" ? cost.usd : NaN));
    }
  });
});
