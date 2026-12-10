// Count problems (grading "model"): the learner's data model is counted against the problem's workload
// (src/sim/counts.ts), checked against its count checks, classified and given its approach's feedback.
// Deterministic and pure: counts have no randomness, so one evaluation settles every claim.
import { type Claim, type CountCheck, COUNTS_CASE, DataModel, domainGaps, type OpCounts, type Problem, type Tag } from "@/src/contracts";
import { countCosts } from "@/src/sim/counts";
import { classifyModel, holds, type Match, OTHER } from "./classify";
import { renderTemplate, type Values } from "./feedback";

export type CheckResult = { id: string; label: string; pass: boolean; actual: number; max: number };

export function checkResults(checks: CountCheck[], counts: OpCounts[]): CheckResult[] {
  return checks.map((c) => {
    const oc = counts.find((x) => x.op === c.op);
    // An operation the model cannot answer fails every check on it.
    const actual = !oc || oc.error ? Infinity : oc[c.metric];
    return { id: c.id, label: c.label, pass: actual <= c.max, actual, max: c.max };
  });
}

// Template numbers: `<op id>.<metric>` for every operation, e.g. %{rename-org.copiesUpdated}.
export function countValues(counts: OpCounts[]): Values {
  const out: Values = {};
  for (const c of counts) if (!c.error) for (const m of ["lookups", "roundTrips", "copiesUpdated", "joinDepth", "hops"] as const) out[`${c.op}.${m}`] = Number(c[m].toPrecision(3));
  return out;
}

// A claim on a data model. `fails` names check ids: exactly those fail. `count` bounds one count.
export function modelClaimHolds(claim: Claim, counts: OpCounts[], checks: CheckResult[]): boolean {
  if (claim.kind === "fails") return JSON.stringify(checks.filter((c) => !c.pass).map((c) => c.id).sort()) === JSON.stringify([...claim.invariants].sort());
  if (claim.kind !== "count") throw new Error(`a ${claim.kind} claim needs the simulator`);
  const c = counts.find((x) => x.op === claim.op);
  if (!c || c.error) return false;
  const v = c[claim.metric];
  return (claim.min === undefined || v >= claim.min) && (claim.max === undefined || v <= claim.max);
}

export type ModelFeedback = {
  match: Match;
  title?: string;
  tags: Tag[];
  counts: OpCounts[];
  checks: CheckResult[];
  gaps: string[]; // where the model departs from the domain; counts still run on what is there
  passed: boolean;
  lines: { type: "essential" | "actionable" | "note"; md: string }[];
  tradeoffsMd?: string;
  whyMd?: string;
  values: Values;
  error?: string; // the model did not parse
};

export function modelFeedback(problem: Problem, submitted: unknown): ModelFeedback {
  if (problem.grading !== "model" || !problem.workload || !problem.domain) throw new Error(`${problem.id} is not graded by counts`);
  const parsed = DataModel.safeParse(submitted);
  if (!parsed.success) {
    const error = `the data model is not valid: ${parsed.error.issues[0]?.message}`;
    return { match: OTHER, tags: [], counts: [], checks: [], gaps: [error], passed: false, lines: [], values: {}, error };
  }
  const model = parsed.data;
  const counts = countCosts(model, problem.workload);
  const checks = checkResults(problem.checks, counts);
  const { tags, match } = classifyModel(problem, model, checks.filter((c) => !c.pass).map((c) => c.id));
  const values = countValues(counts);
  const approach = match.kind === "approach" ? problem.approaches.find((a) => a.id === match.id) : undefined;
  const wrong = match.kind === "wrong" ? problem.wrong.find((w) => w.id === match.id) : undefined;
  const tagSet = new Set(tags);
  const lines: ModelFeedback["lines"] = [];
  for (const f of approach?.feedback ?? []) {
    if (!holds(tagSet, { matches: f.when.all, unless: f.when.none })) continue;
    const r = renderTemplate(f.md, values);
    if (!r.missing.length) lines.push({ type: f.type, md: r.md });
  }
  return {
    match,
    title: approach?.title ?? wrong?.title,
    tags,
    counts,
    checks,
    gaps: domainGaps(model, problem.domain),
    passed: checks.every((c) => c.pass),
    lines,
    tradeoffsMd: approach?.tradeoffsMd,
    whyMd: wrong ? renderTemplate(wrong.whyMd, values).md : undefined,
    values,
  };
}

export { COUNTS_CASE };
