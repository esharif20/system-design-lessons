// GH-116, lane w: the full designs of four more problems, held to the GH-115 rule. Every box either
// fails a check when it goes, or is listed in reviewOnly with the reason the run cannot test it.
import { describe, expect, it } from "vitest";
import type { DesignGraph } from "@/src/contracts";
import { simulate } from "@/src/sim/des";
import { variantId } from "@/src/scenario/variants/core";
import { breakingPoint } from "@/src/slices/sweep";
import { dropped, failed, joined, merged, set } from "./designEdits";
import { loadScenario } from "./index";
import { sliceId } from "./slices";

type Smaller = { what: string; edit: (g: DesignGraph) => DesignGraph };
type Row = {
  product: string;
  slice: string;
  size: [number, number]; // how many boxes the full design may have
  tested: string[];
  // Smaller or weaker designs that do the same work, and the check that turns each one down.
  needs: (Smaller & { check: string; requests?: number })[];
  // Smaller designs that pass every check: why those boxes are marked as reviewed.
  spare: (Smaller & { label: string })[];
};

const ROWS: Row[] = [
  {
    product: "rate-limiter", slice: "runaway-client", size: [8, 12],
    tested: ["Per-client limit", "API servers", "Data"],
    needs: [
      { what: "the limiter: without it the loop reaches the gateway", edit: (g) => joined(g, "rl"), check: "normal_p99" },
      { what: "a limit the API can carry: at 20,000 a second the loop still swamps it", edit: (g) => set(g, "rl", { rps: 20_000 }), check: "normal_p99" },
      { what: "the API servers' own pool: the rules service cannot take their work too", edit: (g) => merged(g, "app", "rules"), check: "normal_p99" },
      { what: "a path for changing limits: without the rules service nothing saves one", edit: (g) => dropped(g, "rules"), check: "change_p99" },
    ],
    spare: [
      { label: "Edge load balancer", what: "no balancer", edit: (g) => joined(g, "lb") },
      { label: "Client counters", what: "no counters", edit: (g) => dropped(g, "counts") },
      { label: "Gateway", what: "no gateway", edit: (g) => joined(g, "gateway") },
      { label: "Rules service", what: "limits saved by the API servers", edit: (g) => merged(g, "rules", "app") },
      { label: "Rules", what: "rules kept in the main database", edit: (g) => merged(g, "rulesdb", "db") },
    ],
  },
];

describe.each(ROWS)("the full design of $product", ({ product, slice, size, tested, needs, spare }) => {
  const at = (v: number) => loadScenario(variantId(sliceId(product, slice, "mid"), v));
  const best = (s: ReturnType<typeof at>) => s.referenceSolutions.find((r) => r.id === "full-design")!.graph;
  const s = at(1);
  const full = best(s);
  const review = s.reviewOnly!;
  const boxes = full.nodes.filter((n) => n.type !== "client");

  it("is the best reference, and every box is tested or has a reason", () => {
    expect(Math.max(...s.referenceSolutions.map((r) => r.rank))).toBe(s.referenceSolutions.find((r) => r.id === "full-design")!.rank);
    expect(boxes.length).toBeGreaterThanOrEqual(size[0]);
    expect(boxes.length).toBeLessThanOrEqual(size[1]);
    for (const r of review) {
      expect(boxes.find((n) => n.label === r.label)?.type, r.label).toBe(r.type);
      expect(r.why.length, r.label).toBeGreaterThan(40);
    }
    const reviewed = new Set(review.map((r) => r.label));
    expect(boxes.map((n) => n.label!).filter((l) => !reviewed.has(l))).toEqual(tested);
    expect(spare.map((x) => x.label).sort()).toEqual([...reviewed].sort());
  });

  it.each(tested)("fails a check without the %s", (label) => {
    expect(failed(dropped(full, boxes.find((n) => n.label === label)!.id), s.testCases)).not.toEqual([]);
  });
  it.each(needs)("needs $what", ({ edit, check, requests }) => {
    for (const seed of [1, 2, 3]) expect(failed(edit(full), s.testCases.map((tc) => ({ ...tc, seed })), requests)).toContain(check);
  }, 60_000);
  // The other half of the promise: these really do make no difference to the run.
  it.each(spare)("still passes with $what, so $label is marked as reviewed", ({ edit }) => {
    expect(failed(edit(full), s.testCases)).toEqual([]);
  });

  it.each([1, 2, 3])("breaks at the same load within one step on seeds 1 to 3 (variant %i)", async (v) => {
    const x = at(v);
    const found: number[] = [];
    for (const seed of [1, 2, 3]) found.push((await breakingPoint(best(x), x.testCases.map((tc) => ({ ...tc, seed })), async (g, tc, maxRequests) => simulate(g, tc, { maxRequests }))).at!);
    expect(Math.min(...found)).toBeGreaterThan(1);
    expect(Math.max(...found) - Math.min(...found), found.join()).toBeLessThanOrEqual(0.1 + 1e-9);
  }, 60_000);
});
