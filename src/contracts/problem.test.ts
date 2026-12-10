import { describe, expect, it } from "vitest";
import { problem } from "@/src/problems/__fixtures__/problem";
import { modelProblem } from "@/src/problems/__fixtures__/modelProblem";
import { Patterns, Problem, Tag } from "./problem";

const raw = () => structuredClone(problem) as Record<string, unknown> & typeof problem;
const messages = (x: unknown) => {
  const r = Problem.safeParse(x);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe("Problem", () => {
  it("parses the fixture", () => {
    expect(messages(raw())).toEqual([]);
  });

  it("needs a start design for fix, add and failure formats", () => {
    const p = raw();
    delete (p as { start?: unknown }).start;
    expect(messages({ ...p, params: {} })).toContain("a fix problem needs a start design");
  });

  it("checks expectations and claims against the test cases' invariants", () => {
    const p = raw();
    p.approaches[0].expect = [{ testCase: "main", pass: ["nope"], fail: [] }];
    p.wrong[0].claims = [{ kind: "fails", testCase: "gone", invariants: ["p99"] }];
    expect(messages(p)).toEqual(expect.arrayContaining(["main has no invariant nope", "unknown test case gone"]));
  });

  it("wants two approaches, two wrong designs, unique ids and defaults inside their range", () => {
    const p = raw();
    expect(messages({ ...p, wrong: p.wrong.slice(0, 1) }).length).toBeGreaterThan(0);
    p.wrong[1].id = "cache-aside";
    p.params.rps.default = 999;
    expect(messages(p)).toEqual(expect.arrayContaining(["approach and wrong-design ids must be unique", "default must lie in [min, max]"]));
  });

  it("needs bands for a predict problem and a valid answer and probes for a spot question", () => {
    expect(messages({ ...raw(), format: "predict" })).toContain("a predict problem needs bands");
    expect(messages({ ...raw(), format: "predict", predict: { bands: [{ testCase: "main", low: 5, high: 1 }] } })).toContain("low must be below high");
    const claim = { kind: "fails", invariants: [] };
    const spot = {
      promptMd: "?",
      answer: "zz",
      options: ["a", "b", "c"].map((id) => ({ id, label: id, claim: id === "c" ? { ...claim, probe: "nope" } : claim, whyMd: "x" })),
    };
    const m = messages({ ...raw(), approaches: [], wrong: [], spot });
    expect(m).toEqual(expect.arrayContaining(["no option zz", "unknown probe nope"]));
    expect(m).not.toContain("a problem needs two approaches");
    expect(messages({ ...raw(), approaches: [] })).toContain("a problem needs two approaches");
  });

  it("checks count problems: domain, workload, checks, models true to the domain, no graphs", () => {
    const m = structuredClone(modelProblem);
    expect(messages(m)).toEqual([]);
    expect(messages({ ...m, checks: [{ id: "x", label: "x", op: "nope", metric: "lookups", max: 1 }] })).toContain("unknown operation nope");
    m.approaches[0].model = { ...m.approaches[0].model!, relationships: [] };
    (m.wrong[0] as Record<string, unknown>).graph = problem.start;
    m.wrong[1].claims = [{ kind: "bottleneck", nodeType: "database" }];
    expect(messages(m)).toEqual(expect.arrayContaining(["refs: relationship author has no storage", "copy needs a data model and no graph", "a bottleneck claim does not fit a model problem"]));
    expect(messages({ ...modelProblem, domain: undefined })).toContain("a count problem needs a domain and a workload");
    expect(messages({ ...raw(), testCases: [] })).toContain("a simulator problem needs a test case");
  });

  it("only takes category:thing tags", () => {
    expect(Tag.safeParse("cache:aside").success).toBe(true);
    expect(Tag.safeParse("fails:ticket-drop.p99").success).toBe(true);
    expect(Tag.safeParse("cache").success).toBe(false);
  });
});

describe("Patterns", () => {
  const pat = (id: string, needs: string[]) => ({ id, slug: id.toLowerCase(), title: id, needs, chapters: [1], shape: "pick", grading: "G" });
  it("rejects unknown prerequisites and cycles", () => {
    expect(Patterns.safeParse([pat("P1", []), pat("P2", ["P1"])]).success).toBe(true);
    expect(Patterns.safeParse([pat("P1", ["P9"])]).success).toBe(false);
    const cyc = Patterns.safeParse([pat("P1", ["P2"]), pat("P2", ["P1"])]);
    expect(cyc.success ? [] : cyc.error.issues.map((i) => i.message).join()).toMatch(/cycle/);
  });
});
