// GH-124: each budget is the full design's cost at London prices plus about 20%, with room for Call it's fix.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { USD_PER_GBP } from "@/src/contracts/money";
import { VARIANTS } from "@/src/scenario/variants";
import { BUDGETS_GBP } from "@/src/scenario/variants/budgets";
import { variantCount, variantId } from "@/src/scenario/variants/core";
import { billFor } from "@/src/sim/bill";
import { loadHidden } from "./hidden";
import { loadScenario } from "./index";
import { listSlices } from "./slices";

// Where Call it's fix costs more than the 20% leaves, the budget has to leave room for it.
const ROOM_FOR_THE_FIX = new Set(["slice.ticketing.event-page", "slice.video-streaming.play-position", "slice.unique-id-generator.order-ids"]);

describe.each(listSlices().map((s) => s.id))("%s", (base) => {
  const id = `${base}.staff`;
  const count = variantCount(VARIANTS[id]);
  const at = (v: number) => loadScenario(variantId(id, v));
  const capOf = (s: ReturnType<typeof at>) => s.testCases.flatMap((tc) => tc.invariants).flatMap((i) => (i.kind === "monthly_cost_below" ? [i.usd] : []));

  it("has a round-pound budget for every variant, in the checks, the level and the fact", () => {
    expect(BUDGETS_GBP[base]).toHaveLength(count);
    for (let v = 1; v <= count; v++) {
      const s = at(v);
      const gbp = BUDGETS_GBP[base][v - 1];
      expect(gbp % 500).toBe(0);
      expect(capOf(s)).toHaveLength(s.testCases.length);
      for (const usd of [...capOf(s), s.levels!.staff.costCapUsd!]) expect(usd / USD_PER_GBP).toBeCloseTo(gbp, 1);
      const fact = loadHidden(variantId(id, v)).facts.find((f) => f.id === "f_cost")!;
      for (const t of [fact.answer, fact.assume]) expect(t).toContain(`£${gbp.toLocaleString("en-GB")} a month`);
    }
  });
  it("is the full design's cost plus about a fifth", () => {
    for (let v = 1; v <= count; v++) {
      const s = at(v);
      const cost = Math.max(...s.testCases.map((tc) => billFor(s.referenceSolutions.at(-1)!.graph, tc).totalGbp));
      const over = BUDGETS_GBP[base][v - 1] / cost;
      expect(over, `variant ${v}`).toBeGreaterThanOrEqual(1.195);
      expect(over, `variant ${v}`).toBeLessThan(ROOM_FOR_THE_FIX.has(base) ? 1.6 : 1.24);
    }
  });
  it("says in an author note how it was reached", () => {
    const [, product, slice] = base.split(".");
    const notes: string[] = JSON.parse(readFileSync(`content/slices/${product}/${slice}/hidden.json`, "utf8"))._arithmetic;
    expect(notes.join(" ")).toContain(`Why £${BUDGETS_GBP[base][0].toLocaleString("en-GB")}: `);
  });
});
