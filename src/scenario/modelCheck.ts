"use server";
// The code half of a model scenario's grade, run before submit. It runs on the server because the
// requirements live in hidden.json: only each check's sentence and its verdict go to the browser,
// never the pass marks of the references or anything the AI grader reads.
import { loadScenario } from "@/src/content";
import { loadHidden } from "@/src/content/hidden";
import { modelCodeGrade } from "@/src/review/modelGrade";

export type ModelCheck = {
  requirements: { id: string; check: string; pass: boolean; critique: string }[];
  onSubmit: { id: string; check: string }[]; // marked by the AI reviewer once submitted
};

export async function checkModel(scenarioId: string, model: unknown): Promise<ModelCheck> {
  const scenario = loadScenario(String(scenarioId));
  const hidden = loadHidden(scenario.id);
  const { requirements } = modelCodeGrade(scenario, hidden, model);
  return {
    requirements: requirements.map(({ id, check, pass, critique }) => ({ id, check, pass, critique: critique ?? "" })),
    onSubmit: hidden.requirements.filter((r) => !r.code).map(({ id, check }) => ({ id, check })),
  };
}
