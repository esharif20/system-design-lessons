import { describe, expect, it } from "vitest";
import type { DesignGraph, SimResult, TestCase } from "@/src/contracts";
import { engine } from "@/src/sim";
import { cacheAside, problem, result, start } from "./__fixtures__/problem";
import { loadProblem } from "./load";
import { probeApproximation, problemFeedback, renderTemplate, resultValues, RUN_REQUESTS, SCALED_NOTE, type Sim } from "./feedback";

// A fake simulator: the cold-cache probe (hit rate 0.2) is slow, everything else is quick.
function fakeSim(calls: { tc: TestCase; maxRequests?: number }[] = []): Sim {
  return {
    simulate: (graph: DesignGraph, tc: TestCase, opts) => {
      calls.push({ tc, maxRequests: opts?.maxRequests });
      const cold = graph.nodes.some((n) => n.type === "cache" && n.params.hitRate === 0.2);
      return result({ testCaseId: tc.id, p99: cold ? 250 : 40, util: { a: 0.2, d: cold ? 0.99 : 0.3 }, scaledDurationS: 5 });
    },
  };
}

describe("renderTemplate", () => {
  it("fills placeholders and reports the ones it cannot", () => {
    expect(renderTemplate("p99 %{p99} ms, %{a.b-c}", { p99: 12, "a.b-c": "x" })).toEqual({ md: "p99 12 ms, x", missing: [] });
    expect(renderTemplate("%{nope} and %{p99}", { p99: 1 })).toEqual({ md: "%{nope} and 1", missing: ["nope"] });
  });
});

describe("resultValues", () => {
  it("quotes p99, error rate, bottleneck and cost under a prefix", () => {
    const v = resultValues(start, result({ p99: 123.456, util: { a: 0.2, d: 0.876 } }), "x.");
    expect(v).toMatchObject({ "x.p99": 123, "x.p99.read": 123, "x.errorPct": 0, "x.bottleneck": "database", "x.bottleneckPct": 88, "x.costUsd": 12 });
    expect(v["x.lagP99"]).toBeUndefined();
    expect(resultValues(start, result({ p99: 4.44 })).p99).toBe(4.4);
  });
});

describe("probeApproximation", () => {
  it("labels a patch as a steady state and leaves real failures alone", () => {
    expect(probeApproximation(problem.approaches[0].probes[0])).toMatch(/cache hitRate at 0.2 for the whole run, a steady state/);
    expect(probeApproximation(problem.approaches[0].probes[1])).toBeUndefined();
  });
});

describe("problemFeedback", () => {
  it("runs each case and each runnable probe once at the request budget, and renders the lines that hold", () => {
    const calls: { tc: TestCase; maxRequests?: number }[] = [];
    const f = problemFeedback(fakeSim(calls), problem, cacheAside, { values: { rps: 150 } });
    expect(f.match).toEqual({ kind: "approach", id: "cache-aside" });
    expect(calls.map((c) => c.tc.id)).toEqual(["main", "spike", "main+cold"]);
    expect(calls.every((c) => c.maxRequests === RUN_REQUESTS && c.tc.load.rps === 150)).toBe(true);
    expect(f.probes.find((p) => p.id === "q-down")?.skipped).toEqual(["queue"]);
    expect(f.tags).toContain("probe-fails:cold");
    // The lag line has no number (no queue), so it is dropped rather than printed half-filled.
    expect(f.lines.map((l) => l.md)).toEqual(["p99 40 ms, cold 250 ms at 150 rps.", "Cold fails."]);
    expect(f.notes).toContain(SCALED_NOTE);
    expect(f.notes.some((n) => n.startsWith("Approximation:"))).toBe(true);
    expect(f.tradeoffsMd).toBe("Cheap.");
    expect(f.passed).toBe(true);
  });

  it("explains a wrong design with its own numbers and runs no probes", () => {
    const sim: Sim = { simulate: (_g, tc) => result({ testCaseId: tc.id, p99: 300 }) as SimResult };
    const f = problemFeedback(sim, problem, problem.wrong[0].graph!);
    expect(f.match).toEqual({ kind: "wrong", id: "more-app" });
    expect(f.whyMd).toBe("Still 300 ms.");
    expect(f.probes).toEqual([]);
    expect(f.passed).toBe(false);
  });

  it("runs with the real engine, deterministically", () => {
    const a = problemFeedback(engine, problem, cacheAside, { seed: 7 });
    const b = problemFeedback(engine, problem, cacheAside, { seed: 7 });
    expect(a.values).toEqual(b.values);
    expect(a.results).toHaveLength(2);
  });

  // GH-66 review: only a cache-aside read falls back to the database, so a read-through board must
  // not be told it did.
  it("tells a read-through board its reads failed with the cache down, not that they fell back", () => {
    const p = loadProblem("celebrity-timeline");
    const g = p.approaches.find((a) => a.id === "hybrid")!.graph!;
    const through = { ...g, edges: g.edges.map((e) => (e.id === "e_miss" ? { ...e, from: "cache", missOf: undefined } : e)) };
    const aside = problemFeedback(engine, p, g).lines.map((l) => l.md).join("\n");
    const f = problemFeedback(engine, p, through);
    expect(f.match.id).toBe("hybrid");
    expect(f.tags).toContain("probe-fails:cache-down");
    const text = f.lines.map((l) => l.md).join("\n");
    expect(text).not.toMatch(/fall back/);
    expect(text).toMatch(/% of requests fail/);
    expect(aside).toMatch(/fall back to the database/);
  });
});
