import { describe, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import { engine } from "@/src/sim";
import { graph, scenarioPublic } from "./__fixtures__/scenario";
import { beatShare, mainOp, p99Runs, referenceShares } from "./references";

const CH01 = ["ddia-1e.1.home-timeline", "ddia-1e.1.llm-latency-budget"];

describe("reference ranking", () => {
  // Content check: rank 1 is the worst, so each reference must beat the one ranked below it on the
  // main test case. A failure here is a content fix for the scenario's owner.
  for (const id of CH01) {
    it(`${id}: references rank in order on the main test case`, () => {
      const s = loadScenario(id);
      const tc = s.testCases[0];
      const refs = [...s.referenceSolutions].sort((a, b) => a.rank - b.rank);
      const runs = refs.map((r) => p99Runs(engine, r.graph, tc));
      const report = refs.map((r, i) => {
        const sorted = [...runs[i]].sort((a, b) => a - b);
        return `${r.id} (rank ${r.rank}): median p99 ${sorted[Math.floor(sorted.length / 2)]?.toFixed(1)} ms`;
      });
      for (let i = 1; i < refs.length; i++) {
        const share = beatShare(runs[i], runs[i - 1]);
        expect(share, `${refs[i].id} should beat ${refs[i - 1].id} on ${mainOp(tc)} p99 (${report.join("; ")})`).toBeGreaterThan(0.5);
      }
      // Seeded, so the outcome never depends on speed; it is three designs' full Monte Carlo, which
      // took 34 s with every builder's suite on the same machine. Only a hang should fail it.
    }, 180_000);
  }
});

describe("referenceShares", () => {
  it("gives one share per reference, worst first, between 0 and 1", () => {
    const shares = referenceShares(engine, scenarioPublic, graph);
    expect(shares.map((s) => s.id)).toEqual(scenarioPublic.referenceSolutions.map((r) => r.id));
    for (const s of shares) {
      expect(s.youBeatShare).toBeGreaterThanOrEqual(0);
      expect(s.youBeatShare).toBeLessThanOrEqual(1);
    }
  });

  it("ties a design with itself", () => {
    const tc = scenarioPublic.testCases[0];
    const runs = p99Runs(engine, graph, tc);
    expect(beatShare(runs, runs)).toBe(0.5);
    expect(beatShare([1, 2], [2, 3])).toBe(1);
    expect(beatShare([], [])).toBe(0.5);
  });
});
