// GH-98 acceptance on the real drawings in src/whiteboard/corpus/. Tier 1 holds on every drawing (hard
// tests). Tier 2 (same verdict per check and same bottleneck as the intended design) and tier 3 (taps,
// right cards) are measured into the report; until thresholds are set with the owner, only a floor on
// the tier 2 count is pinned, so a regression shows. Held-out drawings run only with ACCEPT_HELDOUT=1.
// ACCEPTANCE_REPORT=<path> writes the markdown report there.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { evaluate, type Row } from "./harness";
import { generatedDrawings } from "./generated";
import { loadCorpus } from "./intent";
import { reportMarkdown, summary } from "./report";
import { resolveScenario } from "./scenario";

const TIER2_OPEN = 16; // of 18 visible drawings, batches 1-2 (13 before the batch 2 fixes, 0 before any)

// Held-out drawings run only when the Lead asks (ACCEPT_HELDOUT=1), so they never steer reader fixes.
const drawings = loadCorpus().filter((d) => d.intent.heldOut === false || process.env.ACCEPT_HELDOUT === "1");
const cache = new Map<string, ReturnType<typeof resolveScenario>>();
const scenarios = (id: string) => cache.get(id) ?? cache.set(id, resolveScenario(id)).get(id)!;
const rows: Row[] = drawings.map((d) => evaluate(d, scenarios, { real: true }));
// Smoke test of the pipeline on generated boards; reported apart, never gated beyond tier 1 on tidy boards.
const generated: Row[] = generatedDrawings().map((d) => evaluate(d, scenarios, { real: d.id.endsWith(":none") }));

describe("drawing → simulation acceptance (GH-98)", () => {
  it("reports every drawing", () => {
    const out = process.env.ACCEPTANCE_REPORT;
    if (out) {
      mkdirSync(path.dirname(out), { recursive: true });
      writeFileSync(out, reportMarkdown([...rows, ...generated], path.dirname(out)));
    }
    const s = summary(rows);
    console.log(`\n${drawings.length} drawings; tier 1 ${s.tier1}; tier 2 ${s.tier2}; taps ${s.taps.toFixed(1)}; right cards ${(s.rightShare * 100).toFixed(0)}%`);
    expect(rows.length).toBe(drawings.length);
  });

  // Raise these as the reader improves; never lower them to make a change pass.
  it("tier 2 does not regress: drawings with the intended verdict and bottleneck", () => {
    const open = rows.filter((r) => !r.heldOut && r.verdictMatches).map((r) => r.id);
    expect(open.length, open.join(", ")).toBeGreaterThanOrEqual(TIER2_OPEN);
  });

  it("the pipeline holds on generated boards drawn exactly from a reference design", () => {
    const clean = generated.filter((r) => r.id.endsWith(":none"));
    expect(clean.length).toBeGreaterThanOrEqual(20);
    for (const r of clean) expect({ id: r.id, stage: r.stage, note: r.note, tier1: r.tier1 }).toEqual({ id: r.id, stage: "none", note: "", tier1: { accounted: [], untapped: [], ignoredRead: [], entryPoints: true, pure: true } });
  });

  describe.each(rows.map((r) => [r.id, r] as const))("%s", (_id, r) => {
    it("is readable: the export loads and the intent names its elements", () => {
      expect(r.error ?? "").toBe("");
    });
    it("tier 1: nothing silent, nothing untapped, notes never read, one reading everywhere", () => {
      expect(r.tier1).toEqual({ accounted: [], untapped: [], ignoredRead: [], entryPoints: true, pure: true });
    });
  });
});
