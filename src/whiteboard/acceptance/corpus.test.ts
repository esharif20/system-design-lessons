// GH-98 acceptance on the real drawings in src/whiteboard/corpus/. Tier 1 holds on every drawing. Tier
// 2 (same verdict per check and same bottleneck as the intended design) holds on every drawing used
// while fixing the reader; held-out drawings are measured and reported, not gated. Tier 3 is measured.
// ACCEPTANCE_REPORT=<path> writes the markdown report there.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { evaluate, type Row } from "./harness";
import { loadCorpus } from "./intent";
import { reportMarkdown, summary } from "./report";
import { resolveScenario } from "./scenario";

const drawings = loadCorpus();
const cache = new Map<string, ReturnType<typeof resolveScenario>>();
const scenarios = (id: string) => cache.get(id) ?? cache.set(id, resolveScenario(id)).get(id)!;
const rows: Row[] = drawings.map((d) => evaluate(d, scenarios, { real: true }));

describe("drawing → simulation acceptance (GH-98)", () => {
  it("reports every drawing", () => {
    const out = process.env.ACCEPTANCE_REPORT;
    if (out) {
      mkdirSync(path.dirname(out), { recursive: true });
      writeFileSync(out, reportMarkdown(rows, path.dirname(out)));
    }
    const s = summary(rows);
    console.log(`\n${drawings.length} drawings; tier 1 ${s.tier1}; tier 2 ${s.tier2}; taps ${s.taps.toFixed(1)}; right cards ${(s.rightShare * 100).toFixed(0)}%`);
    expect(rows.length).toBe(drawings.length);
  });

  describe.each(rows.map((r) => [r.id, r] as const))("%s", (_id, r) => {
    it("is readable: the export loads and the intent names its elements", () => {
      expect(r.error ?? "").toBe("");
    });
    it("tier 1: nothing silent, nothing untapped, notes never read, one reading everywhere", () => {
      expect(r.tier1).toEqual({ accounted: [], untapped: [], ignoredRead: [], entryPoints: true, pure: true });
    });
    it.skipIf(r.heldOut || r.stage === "graph→sim")("tier 2: same verdict per check and same bottleneck as the intended design", () => {
      expect(r.actual).toEqual(r.expected);
      if (r.real) expect(r.real).toMatchObject({ ok: true });
      if (r.style === "tempting") expect(r.temptingFails).toBe(true);
    });
  });
});
