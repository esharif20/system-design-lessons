import { describe, expect, it, vi } from "vitest";
import { loadScenario } from "@/src/content";
import { buildDoc, checkLine } from "./doc";

vi.mock("server-only", () => ({}));
const { loadHidden } = await import("@/src/content/hidden");
const doc = (level: "mid" | "senior" | "staff") => {
  const id = `slice.video-streaming.play-position.${level}`;
  return buildDoc(loadScenario(id), loadHidden(id));
};

describe("build mode's design doc", () => {
  it("holds every fact the level asks for, grouped by kind", () => {
    const mid = doc("mid");
    expect(mid.facts.map((f) => f.id)).not.toContain("f_cost");
    expect(doc("staff").facts.map((f) => f.id)).toContain("f_cost");
    const tags = mid.facts.map((f) => f.tag);
    expect(tags).toEqual([...tags].sort((a, b) => ["functional", "nfr", "scale", "constraint"].indexOf(a) - ["functional", "nfr", "scale", "constraint"].indexOf(b)));
  });
  it("lists every check before the run, with a budget at every level", () => {
    for (const level of ["mid", "senior", "staff"] as const) {
      const d = doc(level);
      expect(d.budgetUsd).toBe(1_662_570); // £1,274,000
      for (const c of d.checks) expect(c.checks.some((t) => t.startsWith("Costs under £"))).toBe(true);
      for (const tc of d.cases) expect(tc.invariants.filter((i) => i.kind === "monthly_cost_below")).toHaveLength(1);
    }
  });
  it("says the scale it runs at", () => expect(doc("mid").scaleNoteMd).toMatch(/1\/200/));
  it("words each kind of check", () => {
    expect(checkLine({ id: "a", kind: "p99_below", op: "resume", ms: 200 })).toBe("Resume: p99 under 200 ms");
    expect(checkLine({ id: "b", kind: "error_rate_below", max: 0.01 })).toBe("Errors under 1%");
    expect(checkLine({ id: "c", kind: "throughput_at_least", rps: 5000 })).toBe("At least 5,000 requests a second served");
    expect(checkLine({ id: "d", kind: "monthly_cost_below", usd: 1305 })).toBe("Costs under £1,000 a month");
  });
});
