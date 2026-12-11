// POST /api/grade service: finds the submitted session, gets the code grade, runs the AI grader on
// the rubric and returns both. Dependencies come in as parameters so tests pass PGlite and a mock model.
import { and, eq } from "drizzle-orm";
import { ApiFailure } from "@/src/auth/errors";
import type { Db } from "@/src/db";
import { aiSession } from "@/src/db/schema";
import { DataModel, DesignGraph, type GradeResponse, type Level, type ScenarioHidden, type ScenarioPublic } from "@/src/contracts";
import { gradeRubric, type GraderDeps } from "./grader";
import { aiRequirementItems, mergeAiRequirements } from "./modelGrade";
import type { AiSession } from "./sessions";
import { barFor, settleChecks } from "./settle";

export type SubmittedSession = {
  id: string;
  scenarioId: string;
  graph: DesignGraph;
  notesMd: string;
  componentNotes: Record<string, string>;
  estimates: Record<string, number>;
  factsAsked: string[];
  transcript: { role: "user" | "assistant"; text: string }[];
};
export type CodeGrade = (a: { session: AiSession; scenario: ScenarioPublic; hidden: ScenarioHidden }) => Promise<GradeResponse["code"]>;

export type GradeServiceDeps = {
  db: Db;
  grader: GraderDeps;
  loadScenario: (id: string) => ScenarioPublic;
  loadHidden: (id: string) => ScenarioHidden;
  codeGrade: CodeGrade;
};

export async function gradeSession(deps: GradeServiceDeps, who: { userId: string; owner: boolean }, sessionId: string): Promise<GradeResponse> {
  const [row] = await deps.db.select().from(aiSession).where(and(eq(aiSession.id, sessionId), eq(aiSession.userId, who.userId)));
  if (!row) throw new ApiFailure("not_found", "No such session.");
  if (!row.submittedAt || !row.graph) throw new ApiFailure("bad_request", "Submit your design before it is graded.");

  const session: SubmittedSession = {
    id: row.id,
    scenarioId: row.scenarioId,
    graph: DesignGraph.parse(row.graph),
    notesMd: row.notesMd ?? "",
    componentNotes: row.componentNotes ?? {},
    estimates: row.estimates ?? {},
    factsAsked: row.factsAsked,
    transcript: row.transcript,
  };
  const scenario = deps.loadScenario(session.scenarioId);
  const hidden = deps.loadHidden(session.scenarioId);

  // Code first: it costs nothing, and a model call is not worth paying for if it fails.
  const code = await deps.codeGrade({ session: row, scenario, hidden });
  // Requirements code cannot mark go to the grader in the same call as the rubric.
  const byModel = scenario.grading === "model" && code.model;
  const dataModel = DataModel.safeParse(row.dataModel);
  // GH-105: what the design settles by itself is marked by code; the model sees only the rest.
  const settled = settleChecks(scenario, hidden, session.graph);
  const settledIds = new Set(settled.map((x) => x.id));
  const toModel = hidden.rubric.filter((r) => !settledIds.has(r.id));
  const results = toModel.length === 0 && !byModel
    ? []
    : await gradeRubric(deps.grader, {
        userId: who.userId,
        owner: who.owner,
        rubric: byModel ? [...toModel, ...aiRequirementItems(hidden)] : toModel,
        notesMd: session.notesMd,
        componentNotes: session.componentNotes,
        graph: session.graph,
        ...(byModel && dataModel.success ? { dataModel: dataModel.data } : {}),
        transcript: session.transcript,
      });
  // GH-87: each result carries its rubric item's signal for Review; the prompt never sees it.
  const signalled = withBars(hidden, scenario.level ?? "mid", withSignals(hidden, orderLike(hidden, [...settled.map((x) => ({ ...x, by: "code" as const })), ...results])));
  if (!byModel) return { code, rubric: signalled, validated: false };
  const merged = mergeAiRequirements(hidden, code.model!, signalled);
  return { code: { ...code, model: merged.model }, rubric: merged.rubric, validated: false };
}

// Rubric order first, then anything else (the AI requirements) in the order it came.
const orderLike = <T extends { id: string }>(hidden: ScenarioHidden, results: T[]) => {
  const at = (id: string) => { const i = hidden.rubric.findIndex((r) => r.id === id); return i < 0 ? hidden.rubric.length : i; };
  return [...results].sort((a, b) => at(a.id) - at(b.id));
};

// The bar for the learner's level only; the other levels' text never leaves the server.
const withBars = <T extends { id: string }>(hidden: ScenarioHidden, level: Level, results: T[]) =>
  results.map((r) => { const bar = barFor(hidden.rubric.find((x) => x.id === r.id) ?? {}, level); return bar ? { ...r, bar } : r; });

const withSignals = <T extends { id: string }>(hidden: ScenarioHidden, results: T[]) =>
  results.map((r) => { const signal = hidden.rubric.find((x) => x.id === r.id)?.signal; return signal ? { ...r, signal } : r; });
