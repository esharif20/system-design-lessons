// POST /api/grade service: finds the submitted session, gets the code grade, runs the AI grader on
// the rubric and returns both. Dependencies come in as parameters so tests pass PGlite and a mock model.
import { and, eq } from "drizzle-orm";
import { ApiFailure } from "@/src/auth/errors";
import type { Db } from "@/src/db";
import { aiSession } from "@/src/db/schema";
import { DataModel, DesignGraph, type GradeResponse, type ScenarioHidden, type ScenarioPublic } from "@/src/contracts";
import { gradeRubric, type GraderDeps } from "./grader";
import { aiRequirementItems, mergeAiRequirements } from "./modelGrade";
import type { AiSession } from "./sessions";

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
  const results = await gradeRubric(deps.grader, {
    userId: who.userId,
    owner: who.owner,
    rubric: byModel ? [...hidden.rubric, ...aiRequirementItems(hidden)] : hidden.rubric,
    notesMd: session.notesMd,
    componentNotes: session.componentNotes,
    graph: session.graph,
    ...(byModel && dataModel.success ? { dataModel: dataModel.data } : {}),
    transcript: session.transcript,
  });
  // GH-87: each result carries its rubric item's signal for Review; the prompt never sees it.
  const signalled = withSignals(hidden, results);
  if (!byModel) return { code, rubric: signalled, validated: false };
  const merged = mergeAiRequirements(hidden, code.model!, signalled);
  return { code: { ...code, model: merged.model }, rubric: merged.rubric, validated: false };
}

const withSignals = <T extends { id: string }>(hidden: ScenarioHidden, results: T[]) =>
  results.map((r) => { const signal = hidden.rubric.find((x) => x.id === r.id)?.signal; return signal ? { ...r, signal } : r; });
