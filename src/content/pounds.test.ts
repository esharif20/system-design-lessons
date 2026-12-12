// Everything a person reads is in pounds (the content files and the simulator are in dollars). Book
// chapters are left out: a lesson's "$100" there is a price in an example, not a cost in this app.
import { describe, expect, it, vi } from "vitest";
import { LEVELS } from "@/src/contracts";
import { gbpMonth } from "@/src/contracts/money";
import { VARIANTS } from "@/src/scenario/variants";
import { variantCount, variantId } from "@/src/scenario/variants/core";
import { buildDoc } from "@/src/slices/doc";
import { loadScenario } from "./index";
import { listSlices } from "./slices";

vi.mock("server-only", () => ({}));
const { loadHidden } = await import("./hidden");

const DOLLARS = /\$\s?\d/;
const strings = (x: unknown): string[] => (typeof x === "string" ? [x] : x && typeof x === "object" ? Object.values(x).flatMap(strings) : []);
const ids = [...new Set([...Object.keys(VARIANTS), ...listSlices().flatMap((s) => LEVELS.map((l) => `${s.id}.${l}`))])];

describe.each(ids)("%s", (id) => {
  const seeds = Array.from({ length: variantCount(VARIANTS[id]) }, (_, i) => i + 1);
  it("shows no dollar amount, in any size", () => {
    for (const v of seeds) {
      const [pub, hidden] = [loadScenario(variantId(id, v)), loadHidden(variantId(id, v))];
      expect([...strings(pub), ...strings(hidden)].filter((t) => DOLLARS.test(t))).toEqual([]);
    }
  });
  it.runIf(id.startsWith("slice."))("gives one budget in the fact, the check and the document", () => {
    for (const v of seeds) {
      const [pub, hidden] = [loadScenario(variantId(id, v)), loadHidden(variantId(id, v))];
      const cap = pub.testCases.flatMap((t) => t.invariants).find((i) => i.kind === "monthly_cost_below");
      const fact = hidden.facts.find((f) => f.id === "f_cost");
      if (cap?.kind === "monthly_cost_below" && fact) {
        expect(fact.answer).toContain(gbpMonth(cap.usd));
        if (fact.assume) expect(fact.assume).toContain(gbpMonth(cap.usd));
      }
      expect(strings(buildDoc(pub, hidden)).filter((t) => DOLLARS.test(t))).toEqual([]);
    }
  });
});

it("shows none in the list of slices", () => {
  expect(listSlices().flatMap(strings).filter((t) => DOLLARS.test(t))).toEqual([]);
});
