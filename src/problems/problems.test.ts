// Content check for every problem in content/problems (breadth.md section 3.4, items 1 to 5). One
// seeded run of RUN_REQUESTS per graph, test case and seed, never Monte Carlo: a run takes tens of
// milliseconds, so the whole file stays well under a minute. A failure here is a content fix.
import { describe, expect, it } from "vitest";
import type { DesignGraph, Problem, SimResult, TestCase } from "@/src/contracts";
import { engine, unservedOps } from "@/src/sim";
import { missingTargets } from "@/src/sim/probe";
import { checkClaim, claimVerdict, invariantVerdict, MARGIN } from "./claims";
import { classify, holds, OTHER, opKinds, resultTags, structureTags } from "./classify";
import { problemFeedback, renderTemplate, run } from "./feedback";
import { predictResult, spotResult } from "./questions";
import { loadPatterns, loadProblems } from "./load";
import { variant } from "./variant";
import { modelClaimHolds, modelFeedback } from "./model";

const SEEDS = [1, 2, 3];
const all = loadProblems();
const problems = all.filter((p) => p.grading === "sim");

const memo = new Map<string, SimResult>();
const runAt = (id: string, graph: DesignGraph, tc: TestCase, seed: number) => {
  const k = `${id}|${JSON.stringify(tc)}|${seed}`;
  if (!memo.has(k)) memo.set(k, run(engine, graph, tc, seed));
  return memo.get(k)!;
};

const caseOf = (p: Problem, id?: string) => p.testCases.find((t) => t.id === (id ?? p.testCases[0].id))!;
const describeRun = (r: SimResult) => r.invariants.map((i) => `${i.id}=${i.actual.toFixed(3)}/${i.threshold}`).join(", ");

// The authored problem and its param corners: a published variant needs the same outcomes.
function variants(p: Problem): { name: string; problem: Problem; seeds: number[] }[] {
  const out = [{ name: "as written", problem: p, seeds: SEEDS }];
  for (const [k, s] of Object.entries(p.params)) {
    for (const v of [s.min, s.max]) {
      const { testCases } = variant(p, { [k]: v });
      out.push({ name: `${k}=${v}`, problem: { ...p, testCases }, seeds: [SEEDS[0]] });
    }
  }
  return out;
}

describe("patterns", () => {
  it("lists 15 patterns with known prerequisites and a grading tag", () => {
    const ps = loadPatterns();
    expect(ps).toHaveLength(15);
    for (const p of ps) expect(["G", "X", "N"]).toContain(p.grading);
  });
});

for (const p of problems) {
  describe(p.id, () => {
    it("parses, and its start design fails a test case and reads as no known approach", () => {
      // A spot question stands in for the fix step; its options are the mistakes.
      if (p.spot) expect(p.spot.options.length).toBeGreaterThanOrEqual(3);
      else {
        expect(p.approaches.length).toBeGreaterThanOrEqual(2);
        expect(p.wrong.length).toBeGreaterThanOrEqual(2);
      }
      if (!p.start) return;
      const results = p.testCases.map((tc) => runAt("start", p.start!, tc, tc.seed));
      expect(results.some((r) => r.invariants.some((i) => !i.pass))).toBe(true);
      expect(classify(p, p.start, results).match).toEqual(OTHER);
    });

    // Items 1 and 5: each approach is serviceable and passes and fails what it says, at three seeds,
    // clear of every threshold by the margin; param corners at one seed.
    it("every approach passes and fails what it says, with margin", () => {
      for (const v of variants(p)) {
        for (const a of p.approaches) {
          for (const e of a.expect) {
            const tc = caseOf(v.problem, e.testCase);
            expect(unservedOps(a.graph!, tc), `${a.id} serves every operation`).toEqual([]);
            for (const seed of v.seeds) {
              const r = runAt(a.id, a.graph!, tc, seed);
              for (const [want, ids] of [["pass", e.pass], ["fail", e.fail]] as const) {
                for (const id of ids) {
                  const inv = tc.invariants.find((i) => i.id === id)!;
                  const res = r.invariants.find((i) => i.id === id)!;
                  expect(invariantVerdict(inv, res), `${v.name}: ${a.id} should ${want} ${tc.id}.${id} by ${MARGIN * 100}% at seed ${seed} (${describeRun(r)})`).toBe(want);
                }
              }
            }
          }
        }
      }
    });

    // Items 2 and 5: wrong designs fail exactly as claimed, so a feedback line never quotes a
    // claim the simulator does not back.
    it("every wrong design fails exactly as claimed, with margin", () => {
      for (const v of variants(p)) {
        for (const w of p.wrong) {
          for (const c of w.claims) {
            const tc = caseOf(v.problem, c.testCase);
            for (const seed of v.seeds) {
              const r = runAt(w.id, w.graph!, tc, seed);
              const at = `${v.name}: ${w.id} on ${tc.id} at seed ${seed} (${describeRun(r)})`;
              expect(claimVerdict(w.graph!, tc, r, c), `${at}: ${JSON.stringify(c)}`).toBe("holds");
            }
          }
        }
      }
    });

    // Item 3: tags round-trip, and each authored design reaches its own predicate with no tie, so no two
    // approaches overlap.
    it("every design classifies to itself, and to nothing else", () => {
      const candidates = [...p.approaches, ...p.wrong];
      for (const d of candidates) {
        const results = p.testCases.map((tc) => runAt(d.id, d.graph!, tc, tc.seed));
        const { tags, match } = classify(p, d.graph!, results);
        expect(match.id, `${d.id} tags: ${tags.join(" ")}`).toBe(d.id);
        expect(tags).toEqual([...new Set([...structureTags(d.graph!, p.start, opKinds(p)), ...results.flatMap((r) => resultTags(d.graph!, r))])].sort());
        // A more specific predicate may override a broader one, but never tie with another.
        const spec = (c: (typeof candidates)[number]) => c.matches.length + c.unless.length;
        const holding = candidates.filter((c) => holds(new Set(tags), c));
        const top = Math.max(...holding.map(spec));
        expect(holding.filter((c) => spec(c) === top).map((c) => c.id), `${d.id} tags: ${tags.join(" ")}`).toEqual([d.id]);
      }
    });

    // Predict problems: the start design's p99 lies in each band at every seed.
    it.runIf(!!p.predict)("predict bands hold the simulated p99 at three seeds", () => {
      for (const seed of SEEDS) {
        for (const row of predictResult(engine, p, {}, { seed }).rows) {
          expect(row.actual, `${row.testCase} at seed ${seed}`).toBeGreaterThanOrEqual(row.band.low);
          expect(row.actual, `${row.testCase} at seed ${seed}`).toBeLessThanOrEqual(row.band.high);
        }
      }
    });

    // Spot questions: the answer's claim holds and every other option's fails, clear of the margin, at
    // three seeds; every explanation renders.
    it.runIf(!!p.spot)("spot options: only the answer holds, and every why renders", () => {
      const spot = p.spot!;
      for (const o of spot.options) {
        for (const pr of spot.probes) expect(missingTargets(p.start!, pr)).toEqual([]);
        for (const seed of SEEDS) {
          const { verdict, result } = checkClaim(engine, p.start!, p.testCases, o.claim, { seed, probes: spot.probes });
          expect(verdict, `${o.id} at seed ${seed} (${describeRun(result)})`).toBe(o.id === spot.answer ? "holds" : "fails");
        }
      }
      const r = spotResult(engine, p, spot.answer);
      expect(r.correct).toBe(true);
      for (const o of spot.options) expect(renderTemplate(o.whyMd, r.values).missing, o.id).toEqual([]);
    });

    // Item 4: every template renders on its own approach, with every probe run.
    it("every feedback template and why renders with its numbers", () => {
      for (const a of p.approaches) {
        for (const pr of a.probes) expect(missingTargets(a.graph!, pr), `${a.id}/${pr.id} targets`).toEqual([]);
        const f = problemFeedback(engine, p, a.graph!);
        expect(f.match).toEqual({ kind: "approach", id: a.id });
        expect(f.probes.every((x) => x.result)).toBe(true);
        for (const line of a.feedback) {
          const r = renderTemplate(line.md, f.values);
          expect(r.missing, `${a.id}: ${line.md}`).toEqual([]);
          expect(r.md).not.toMatch(/undefined|NaN/);
        }
        expect(f.lines.length).toBeGreaterThan(0);
      }
      for (const w of p.wrong) {
        const f = problemFeedback(engine, p, w.graph!);
        expect(f.match).toEqual({ kind: "wrong", id: w.id });
        expect(renderTemplate(w.whyMd, f.values).missing, w.id).toEqual([]);
        expect(f.whyMd).not.toMatch(/%\{|undefined|NaN/);
      }
    });
  });
}

// Count problems: counts are exact, so one evaluation per design settles every claim (no seeds or
// margins). The same items as above: outcomes as stated, wrong claims verified, unique classification,
// templates render.
for (const p of all.filter((x) => x.grading === "model")) {
  describe(p.id, () => {
    const designs = [...p.approaches.map((d) => ({ d, kind: "approach" as const })), ...p.wrong.map((d) => ({ d, kind: "wrong" as const }))];
    const evals = new Map(designs.map(({ d }) => [d.id, modelFeedback(p, d.model)]));

    it("every approach passes and fails the checks it says, and renders its feedback", () => {
      for (const a of p.approaches) {
        const f = evals.get(a.id)!;
        expect(f.gaps, a.id).toEqual([]);
        for (const e of a.expect) {
          for (const id of e.pass) expect(f.checks.find((c) => c.id === id)?.pass, `${a.id} should pass ${id}`).toBe(true);
          for (const id of e.fail) expect(f.checks.find((c) => c.id === id)?.pass, `${a.id} should fail ${id}`).toBe(false);
        }
        for (const line of a.feedback) expect(renderTemplate(line.md, f.values).missing, `${a.id}: ${line.md}`).toEqual([]);
        expect(f.lines.length).toBeGreaterThan(0);
      }
    });

    it("every wrong design does exactly what it claims", () => {
      for (const w of p.wrong) {
        const f = evals.get(w.id)!;
        for (const c of w.claims) expect(modelClaimHolds(c, f.counts, f.checks), `${w.id}: ${JSON.stringify(c)} (${f.checks.map((x) => `${x.id}=${x.actual}/${x.max}`).join(", ")})`).toBe(true);
        expect(renderTemplate(w.whyMd, f.values).missing, w.id).toEqual([]);
      }
    });

    it("every data model classifies to itself, with no tie", () => {
      const spec = (c: { matches: string[]; unless: string[] }) => c.matches.length + c.unless.length;
      for (const { d, kind } of designs) {
        const f = evals.get(d.id)!;
        expect(f.match, `${d.id} tags: ${f.tags.join(" ")}`).toEqual({ kind, id: d.id });
        const holding = designs.map((x) => x.d).filter((c) => holds(new Set(f.tags), c));
        const top = Math.max(...holding.map(spec));
        expect(holding.filter((c) => spec(c) === top).map((c) => c.id), `${d.id} tags: ${f.tags.join(" ")}`).toEqual([d.id]);
      }
    });
  });
}
