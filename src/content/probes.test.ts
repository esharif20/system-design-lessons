// Each "Break it" probe's lesson makes a claim about what happens; this checks the claim against the
// reference designs on every test case it is offered on, with each case's seed and the run drawer's
// own budget (20 runs of 4,000 requests).
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ScenarioPublic, type DesignGraph, type SimResult, type TestCase } from "@/src/contracts";
import { monteCarlo } from "@/src/sim";
import { applyProbe, caseConflict, missingTargets, probeTargets } from "@/src/sim/probe";

const load = (slug: string) => ScenarioPublic.parse(JSON.parse(readFileSync(path.join(process.cwd(), "content/ddia-1e/ch01/scenarios", slug, "scenario.json"), "utf8")));
// The drawer's own budget and no seed override: each case runs on its own seed, as the learner sees it.
const OPTS = { runs: 20, maxRequests: 4000 };
const worst = (r: SimResult, k: "p99Ms" | "errorRate") => Math.max(...Object.values(r.ops).map((o) => o[k]));
const util = (r: SimResult, id: string) => r.nodes.find((n) => n.id === id)!.utilisation;
const passes = (r: SimResult, id: string) => r.invariants.find((i) => i.id === id)!.pass;
const hasCache = (g: DesignGraph) => g.nodes.some((n) => n.type === "cache");
const dbOf = (g: DesignGraph) => g.nodes.find((n) => n.type === "database")!.id;

type Ctx = { ref: { id: string; graph: DesignGraph }; tc: TestCase };
type Claim = (before: SimResult, after: SimResult, ctx: Ctx) => void;
// Every probe is checked on every test case the drawer offers it on: a case that already breaks the
// same thing turns the probe off (caseConflict), so it is skipped here too.
function check(slug: string, claims: Record<string, Claim>, offered: Record<string, string[]>) {
  const s = load(slug);
  it("has a claim checked for every probe, and every probe fits some reference", () => {
    expect(s.probes.map((p) => p.id).sort()).toEqual(Object.keys(claims).sort());
    for (const p of s.probes) expect(s.referenceSolutions.some((r) => missingTargets(r.graph, p).length === 0), p.id).toBe(true);
    for (const p of s.probes) for (const f of p.failures) expect(probeTargets(p)).toContain(f.nodeType);
  });
  it("offers each probe on the cases that do not already break the same thing", () => {
    const g = s.referenceSolutions.at(-1)!.graph;
    const got = Object.fromEntries(s.probes.map((p) => [p.id, s.testCases.filter((tc) => caseConflict(g, tc, p) === null).map((tc) => tc.id)]));
    expect(got).toEqual(offered);
  });
  for (const tc of s.testCases) {
    for (const ref of s.referenceSolutions) {
      const probes = s.probes.filter((p) => missingTargets(ref.graph, p).length === 0 && caseConflict(ref.graph, tc, p) === null);
      if (!probes.length) continue;
      const before = monteCarlo(ref.graph, tc, OPTS);
      for (const p of probes) {
        it(`${p.id} on ${ref.id}, ${tc.id}, does what its lesson says`, () => {
          const a = applyProbe(ref.graph, tc, p);
          claims[p.id](before, monteCarlo(a.graph, a.testCase, OPTS), { ref, tc });
        });
      }
    }
  }
}

describe("home-timeline probes", () => {
  check("home-timeline", {
    // Reads fall back to the database (GH-66): no errors from the cache, and the database takes every
    // read, many times its load behind a warm cache.
    "cache-down": (b, a, { ref, tc }) => {
      if (tc.failures.every((f) => f.kind !== "down")) expect(passes(a, "errors")).toBe(true);
      expect(util(a, dbOf(ref.graph))).toBeGreaterThan(5 * util(b, dbOf(ref.graph)));
    },
    // Hurts most with no cache; barely moves p99 behind one.
    "db-slow": (b, a, { ref }) => {
      const rise = worst(a, "p99Ms") / worst(b, "p99Ms");
      if (hasCache(ref.graph)) expect(rise).toBeLessThan(1.5);
      else expect(rise).toBeGreaterThan(2);
    },
    // A component near its limit queues and the tail grows; headroom takes it.
    "burst-3x": (b, a, { ref }) => {
      const rise = worst(a, "p99Ms") / worst(b, "p99Ms");
      if (hasCache(ref.graph)) expect(rise).toBeLessThan(1.5);
      else expect(rise).toBeGreaterThan(1.5);
    },
    // Four reads in five miss: the database's load rises many times over.
    "cold-cache": (b, a, { ref }) => {
      const db = dbOf(ref.graph);
      expect(util(a, db)).toBeGreaterThan(5 * util(b, db));
    },
  }, {
    "cache-down": ["steady-peak", "news-spike", "celebrity-post", "db-slow", "store-outage"],
    "db-slow": ["steady-peak", "news-spike", "celebrity-post"],
    "burst-3x": ["steady-peak", "celebrity-post", "db-slow", "store-outage"],
    "cold-cache": ["steady-peak", "news-spike", "celebrity-post", "db-slow", "store-outage"],
  });
});

describe("llm-latency-budget probes", () => {
  check("llm-latency-budget", {
    // The chain's delays add up; the short-prompt design keeps room under the target.
    "llm-slow": (b, a, { ref }) => {
      expect(worst(a, "p99Ms")).toBeGreaterThan(2 * worst(b, "p99Ms"));
      expect(passes(a, "ask_p99")).toBe(ref.id === "stream-and-shrink");
    },
    // Questions during the outage fail: about its share of the measured window (20 of 100 s).
    "llm-down": (_b, a) => {
      expect(worst(a, "errorRate")).toBeGreaterThan(0.1);
      expect(worst(a, "errorRate")).toBeLessThan(0.35);
    },
    // Slow calls fill their slots and the tail grows; faster calls take the burst.
    "burst-3x": (b, a, { ref }) => {
      const rise = worst(a, "p99Ms") / worst(b, "p99Ms");
      if (ref.id === "stream-and-shrink") expect(rise).toBeLessThan(1.2);
      else expect(rise).toBeGreaterThan(1.4);
    },
  }, {
    "llm-slow": ["steady", "lunch-burst"],
    "llm-down": ["steady", "lunch-burst"],
    "burst-3x": ["steady", "slow-drafter"],
  });
});
