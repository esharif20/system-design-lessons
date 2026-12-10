// Grading for scenarios graded by model (ADR 0009). Code counts the learner's data model against the
// workload and marks every requirement it can from those counts (ADR 0005: code grades what code
// can); the rest go to the AI grader beside the rubric, under a prefix so their ids cannot clash.
import { DataModel, domainGaps, type GradeResponse, type OpCounts, type ScenarioHidden, type ScenarioPublic } from "@/src/contracts";
import { countCosts } from "@/src/sim/counts";
import type { RubricItem, RubricResult } from "./grader";

type ModelGrade = NonNullable<GradeResponse["code"]["model"]>;
type Requirement = ScenarioHidden["requirements"][number];

export const AI_REQUIREMENT = "requirement:";
const NO_MODEL = "no data model was submitted";

const METRIC_WORDS: Record<NonNullable<Requirement["code"]>["metric"], string> = {
  lookups: "records looked up",
  roundTrips: "round trips",
  copiesUpdated: "records rewritten",
  joinDepth: "joins deep",
  hops: "graph hops",
};
const fmt = (n: number) => String(Number(n.toPrecision(3)));

function markByCode(r: Requirement & { code: NonNullable<Requirement["code"]> }, counts: OpCounts[]): ModelGrade["requirements"][number] {
  const c = counts.find((x) => x.op === r.code.op);
  const base = { id: r.id, check: r.check, by: "code" as const };
  if (!c || c.error) return { ...base, pass: false, critique: `Your model cannot answer "${c?.label ?? r.code.op}": ${c?.error ?? "no such operation"}.` };
  const got = c[r.code.metric];
  const pass = got <= r.code.max;
  return { ...base, pass, critique: `${c.label}: ${fmt(got)} ${METRIC_WORDS[r.code.metric]}; at most ${fmt(r.code.max)} passes. Counts use our example sizes.` };
}

// The code half: counts, gaps against the domain, and requirements that have a `code` check.
export function modelCodeGrade(scenario: ScenarioPublic, hidden: ScenarioHidden, submitted: unknown): ModelGrade {
  const workload = scenario.workload ?? [];
  const parsed = submitted == null ? null : DataModel.safeParse(submitted);
  const model = parsed?.success ? parsed.data : null;
  const error = parsed && !parsed.success ? `the data model is not valid: ${parsed.error.issues[0]?.message}` : NO_MODEL;
  const counts: OpCounts[] = model
    ? countCosts(model, workload)
    : workload.map((op) => ({ op: op.id, label: op.label, kind: op.kind, perSecond: op.perSecond, lookups: 0, roundTrips: 0, copiesUpdated: 0, joinDepth: 0, hops: 0, error }));
  const gaps = model ? (scenario.domain ? domainGaps(model, scenario.domain) : []) : [error];
  const requirements = hidden.requirements.flatMap((r) => (r.code ? [markByCode({ ...r, code: r.code }, counts)] : []));
  return { counts, gaps, requirements };
}

// Requirements without a code check, as rubric items for the AI grader.
export const aiRequirementItems = (hidden: ScenarioHidden): RubricItem[] =>
  hidden.requirements.filter((r) => !r.code).map((r) => ({ id: `${AI_REQUIREMENT}${r.id}`, check: r.check, guide: r.guide }));

// Splits the grader's answers back into rubric results and AI-marked requirements, in the
// scenario's order: code-marked and AI-marked requirements as one list.
export function mergeAiRequirements(hidden: ScenarioHidden, model: ModelGrade, results: RubricResult[]): { rubric: RubricResult[]; model: ModelGrade } {
  const byId = new Map(results.filter((r) => r.id.startsWith(AI_REQUIREMENT)).map((r) => [r.id.slice(AI_REQUIREMENT.length), r]));
  const coded = new Map(model.requirements.map((r) => [r.id, r]));
  const requirements = hidden.requirements.flatMap((r) => {
    if (coded.has(r.id)) return [coded.get(r.id)!];
    const v = byId.get(r.id);
    return v ? [{ id: r.id, check: r.check, pass: v.pass, by: "ai" as const, critique: v.critique }] : [];
  });
  return { rubric: results.filter((r) => !r.id.startsWith(AI_REQUIREMENT)), model: { ...model, requirements } };
}
