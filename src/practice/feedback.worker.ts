// The simulator runs for feedback happen off the page's thread: a run per test case and per probe.
// Without a graph it only fills in the wrong designs' text, each from its own run.
import type { DesignGraph, Problem } from "@/src/contracts";
import { problemFeedback, renderTemplate, type ProblemFeedback } from "@/src/problems/feedback";
import { engine } from "@/src/sim";

export type FeedbackRequest = { id: number; problem: Problem; graph?: DesignGraph; values?: Record<string, number> };
export type FeedbackResponse = { id: number; feedback?: ProblemFeedback; why: Record<string, string> } | { id: number; error: string };

self.onmessage = (e: MessageEvent<FeedbackRequest>) => {
  const { id, problem, graph, values } = e.data;
  try {
    const why = Object.fromEntries(problem.wrong.flatMap((w) => (w.graph ? [[w.id, renderTemplate(w.whyMd, problemFeedback(engine, problem, w.graph).values).md]] : [])));
    self.postMessage({ id, why, ...(graph && { feedback: problemFeedback(engine, problem, graph, { values }) }) } satisfies FeedbackResponse);
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : "Feedback failed." } satisfies FeedbackResponse);
  }
};
