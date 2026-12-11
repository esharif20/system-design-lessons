// Grading for lab problems (grading "lab"): the learner's choice of indexes is a design. It is
// recognised by tags, as graphs and data models are, and checked on what EXPLAIN reports for the
// problem's query: rows read, pages touched and the plan's steps. Counts only, never times.
import type { LabCheck, Problem, Tag } from "@/src/contracts";
import { pick, type Match } from "@/src/problems/classify";
import { parseIndex, type Explained } from "./pg";

// One tag per index or view built, by name; "index:none" when nothing is.
export function labTags(chosen: string[]): Tag[] {
  const names = chosen.map((d) => parseIndex(d)?.name).filter((n): n is string => !!n);
  return names.length ? [...new Set(names)].sort().map((n) => `index:${n}`) : ["index:none"];
}

// A design that answers from a view runs its own query, once everything it builds is chosen.
export function queryFor(problem: Pick<Problem, "lab" | "approaches" | "wrong">, chosen: string[]): string {
  const designs = [...problem.approaches, ...problem.wrong].map((d) => d.lab).filter((l) => l?.query && l.indexes.length);
  const fit = designs.find((l) => l!.indexes.every((d) => chosen.includes(d)));
  return fit?.query ?? problem.lab!.pg!.query;
}

// Every index or view any design builds, plus the problem's own candidates, in a stable order.
export function candidatesOf(problem: Pick<Problem, "lab" | "approaches" | "wrong">): string[] {
  const all = [...(problem.lab?.pg?.indexes ?? []), ...[...problem.approaches, ...problem.wrong].flatMap((d) => d.lab?.indexes ?? [])];
  return [...new Set(all)].sort();
}

// `actual` is the counted value against its limit, e.g. "47.7 / 10", where a check has one.
export type LabVerdict = { id: string; label: string; passed: boolean; actual?: string };

export function checkLab(checks: LabCheck[], e: Explained): LabVerdict[] {
  return checks.map((c) => ({
    id: c.id,
    label: c.label,
    passed:
      (c.rowsReadMax === undefined || e.rowsRead <= c.rowsReadMax) &&
      (c.pagesMax === undefined || e.pages <= c.pagesMax) &&
      (!c.node || e.nodes.includes(c.node)) &&
      (!c.notNode || !e.nodes.includes(c.notNode)),
  }));
}

export function classifyLab(problem: Pick<Problem, "approaches" | "wrong">, chosen: string[]): { tags: Tag[]; match: Match } {
  const tags = labTags(chosen);
  return { tags, match: pick(tags, problem.approaches, problem.wrong) };
}
