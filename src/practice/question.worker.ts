// The predict and spot formats run the start design several times; that happens off the page's thread.
import type { Problem } from "@/src/contracts";
import { predictResult, spotResult, type PredictRow, type SpotOption } from "@/src/problems/questions";
import { engine } from "@/src/sim";

export type QuestionRequest =
  | { id: number; kind: "predict"; problem: Problem; guesses: Record<string, number>; values?: Record<string, number> }
  | { id: number; kind: "spot"; problem: Problem; choice: string };
export type PredictAnswer = { rows: PredictRow[] };
export type SpotAnswer = { correct: boolean; answer: string; options: SpotOption[]; notes: string[] };
export type QuestionResponse = { id: number; predict?: PredictAnswer; spot?: SpotAnswer } | { id: number; error: string };

self.onmessage = (e: MessageEvent<QuestionRequest>) => {
  const m = e.data;
  try {
    if (m.kind === "predict") {
      // The full SimResults stay here: the page needs only the rows.
      const { rows } = predictResult(engine, m.problem, m.guesses, { values: m.values });
      self.postMessage({ id: m.id, predict: { rows } } satisfies QuestionResponse);
    } else {
      const { correct, answer, options, notes } = spotResult(engine, m.problem, m.choice);
      self.postMessage({ id: m.id, spot: { correct, answer, options, notes } } satisfies QuestionResponse);
    }
  } catch (err) {
    self.postMessage({ id: m.id, error: err instanceof Error ? err.message : "The run failed." } satisfies QuestionResponse);
  }
};
