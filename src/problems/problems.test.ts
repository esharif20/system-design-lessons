// Content check for every problem in content/problems (breadth.md section 3.4, items 1 to 5). One
// seeded run of RUN_REQUESTS per graph, test case and seed, never Monte Carlo: a run takes tens of
// milliseconds, so the whole file stays well under a minute. A failure here is a content fix.
import { describe, expect, it } from "vitest";
import type { DesignGraph, Invariant, InvariantResult, Problem, SimResult, TestCase } from "@/src/contracts";
import { engine, unservedOps } from "@/src/sim";
import { missingTargets } from "@/src/sim/probe";
import { classify, holds, OTHER, resultTags, structureTags } from "./classify";
import { problemFeedback, renderTemplate, run } from "./feedback";
import { loadPatterns, loadProblems } from "./load";
import { variant } from "./variant";

const SEEDS = [1, 2, 3];
const MARGIN = 0.2; // every pass or fail sits at least this far from its threshold
const problems = loadProblems();

const memo = new Map<string, SimResult>();
const runAt = (id: string, graph: DesignGraph, tc: TestCase, seed: number) => {
  const k = `${id}|${JSON.stringify(tc)}|${seed}`;
  if (!memo.has(k)) memo.set(k, run(engine, graph, tc, seed));
  return memo.get(k)!;
};

// Pass means the actual value is on the good side of the threshold by MARGIN, fail on the bad side.
function clear(inv: Invariant, r: InvariantResult, want: "pass" | "fail"): boolean {
  const higherIsBad = inv.kind !== "throughput_at_least";
  const bad = higherIsBad ? r.actual >= r.threshold * (1 + MARGIN) : r.actual <= r.threshold * (1 - MARGIN);
  const good = higherIsBad ? r.actual <= r.threshold * (1 - MARGIN) : r.actual >= r.threshold * (1 + MARGIN);
  return want === "pass" ? good && r.pass : bad && !r.pass;
}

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
    it("parses, and its start design fails the main test case and reads as no known approach", () => {
      expect(p.approaches.length).toBeGreaterThanOrEqual(2);
      expect(p.wrong.length).toBeGreaterThanOrEqual(2);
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
            expect(unservedOps(a.graph, tc), `${a.id} serves every operation`).toEqual([]);
            for (const seed of v.seeds) {
              const r = runAt(a.id, a.graph, tc, seed);
              for (const [want, ids] of [["pass", e.pass], ["fail", e.fail]] as const) {
                for (const id of ids) {
                  const inv = tc.invariants.find((i) => i.id === id)!;
                  const res = r.invariants.find((i) => i.id === id)!;
                  expect(clear(inv, res, want), `${v.name}: ${a.id} should ${want} ${tc.id}.${id} by ${MARGIN * 100}% at seed ${seed} (${describeRun(r)})`).toBe(true);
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
              const r = runAt(w.id, w.graph, tc, seed);
              const at = `${v.name}: ${w.id} on ${tc.id} at seed ${seed} (${describeRun(r)})`;
              if (c.kind === "fails") {
                expect(r.invariants.filter((i) => !i.pass).map((i) => i.id).sort(), at).toEqual([...c.invariants].sort());
                for (const id of c.invariants) expect(clear(tc.invariants.find((i) => i.id === id)!, r.invariants.find((i) => i.id === id)!, "fail"), `${at}: ${id} by the margin`).toBe(true);
              } else if (c.kind === "bottleneck") {
                const top = r.nodes.find((n) => n.bottleneck);
                expect(w.graph.nodes.find((n) => n.id === top?.id)?.type, at).toBe(c.nodeType);
              } else {
                const p99 = c.op ? r.ops[c.op].p99Ms : Math.max(...Object.values(r.ops).map((o) => o.p99Ms));
                expect(p99, `${at}: p99 above ${c.ms} ms by the margin`).toBeGreaterThanOrEqual(c.ms * (1 + MARGIN));
              }
            }
          }
        }
      }
    });

    // Item 3: tags round-trip, and exactly one predicate holds for each authored design, so no two
    // approaches overlap.
    it("every design classifies to itself, and to nothing else", () => {
      const candidates = [...p.approaches, ...p.wrong];
      for (const d of candidates) {
        const results = p.testCases.map((tc) => runAt(d.id, d.graph, tc, tc.seed));
        const { tags, match } = classify(p, d.graph, results);
        expect(match.id, `${d.id} tags: ${tags.join(" ")}`).toBe(d.id);
        expect(tags).toEqual([...new Set([...structureTags(d.graph, p.start), ...results.flatMap((r) => resultTags(d.graph, r))])].sort());
        const holding = candidates.filter((c) => holds(new Set(tags), c)).map((c) => c.id);
        expect(holding, `${d.id} tags: ${tags.join(" ")}`).toEqual([d.id]);
      }
    });

    // Item 4: every template renders on its own approach, with every probe run.
    it("every feedback template and why renders with its numbers", () => {
      for (const a of p.approaches) {
        for (const pr of a.probes) expect(missingTargets(a.graph, pr), `${a.id}/${pr.id} targets`).toEqual([]);
        const f = problemFeedback(engine, p, a.graph);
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
        const f = problemFeedback(engine, p, w.graph);
        expect(f.match).toEqual({ kind: "wrong", id: w.id });
        expect(renderTemplate(w.whyMd, f.values).missing, w.id).toEqual([]);
        expect(f.whyMd).not.toMatch(/%\{|undefined|NaN/);
      }
    });
  });
}
