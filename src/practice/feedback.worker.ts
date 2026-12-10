// The simulator runs for feedback happen off the page's thread: a run per test case and per probe.
// Without a graph it only fills in the wrong designs' text, each from its own run.
import type { DesignGraph, Problem, SimResult } from "@/src/contracts";
import { problemFeedback, renderTemplate, run, type ProblemFeedback } from "@/src/problems/feedback";
import { variant } from "@/src/problems/variant";
import { engine } from "@/src/sim";

export type FeedbackRequest = { id: number; problem: Problem; graph?: DesignGraph; against?: DesignGraph; values?: Record<string, number> };
export type FeedbackResponse = { id: number; feedback?: ProblemFeedback; compared?: { mine: SimResult; theirs: SimResult }; why: Record<string, string> } | { id: number; error: string };

self.onmessage = (e: MessageEvent<FeedbackRequest>) => {
  const { id, problem, graph, against, values } = e.data;
  try {
    // The compare view: one run of each design on the main test case and its seed, and nothing else.
    if (graph && against) {
      const testCase = variant(problem, values).testCases[0];
      return self.postMessage({ id, why: {}, compared: { mine: run(engine, graph, testCase), theirs: run(engine, against, testCase) } } satisfies FeedbackResponse);
    }
    const why = Object.fromEntries(problem.wrong.flatMap((w) => (w.graph ? [[w.id, renderTemplate(w.whyMd, problemFeedback(engine, problem, w.graph).values).md]] : [])));
    self.postMessage({ id, why, ...(graph && { feedback: problemFeedback(engine, problem, graph, { values }) }) } satisfies FeedbackResponse);
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : "Feedback failed." } satisfies FeedbackResponse);
  }
};
