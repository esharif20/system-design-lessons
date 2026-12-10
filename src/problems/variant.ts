// A problem variant: the problem's params set to chosen values, giving concrete test cases and a start
// design (breadth.md section 3.4, "Parameterised variants"). Values left out keep their defaults, which
// are the authored numbers, so the default variant is the problem as written. Pure.
import type { DesignGraph, Problem, TestCase } from "@/src/contracts";

export type ParamValues = Record<string, number>;

export function paramValues(problem: Pick<Problem, "params">, values: ParamValues = {}): ParamValues {
  const out: ParamValues = {};
  for (const [k, s] of Object.entries(problem.params)) {
    const v = values[k] ?? s.default;
    if (!(v >= s.min && v <= s.max)) throw new Error(`${k} = ${v} is outside [${s.min}, ${s.max}]`);
    out[k] = v;
  }
  return out;
}

export function variant(problem: Pick<Problem, "params" | "testCases" | "start">, values: ParamValues = {}): { testCases: TestCase[]; start?: DesignGraph; values: ParamValues } {
  const vals = paramValues(problem, values);
  let testCases = problem.testCases;
  let start = problem.start;
  for (const [k, s] of Object.entries(problem.params)) {
    const v = vals[k];
    const t = s.target;
    if (t.kind === "rps") testCases = testCases.map((tc) => ({ ...tc, load: { ...tc.load, rps: v } }));
    else if (t.kind === "burst") testCases = testCases.map((tc) => (tc.load.burst ? { ...tc, load: { ...tc.load, burst: { ...tc.load.burst, multiplier: v } } } : tc));
    else if (start) start = { ...start, nodes: start.nodes.map((n) => (n.type === t.nodeType ? { ...n, params: { ...n.params, [t.param]: v } } : n)) };
  }
  return { testCases, start, values: vals };
}
