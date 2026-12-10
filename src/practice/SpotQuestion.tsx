"use client";
// "Spot the failure" (GH-64): the start design, read-only, a question and its options. Choosing runs
// every option's claim, so each holds-or-breaks line quotes the run's own numbers.
import { useId, useMemo, useState } from "react";
import type { Problem } from "@/src/contracts";
import type { Terms } from "@/src/explainer/parse";
import { ReadOnlyLoader } from "@/src/scenario/ReadOnlyLoader";
import type { ReadOnlySource } from "@/src/scenario/ReadOnlyBoard";
import { useAttempt } from "./attempts";
import { Prose } from "./Prose";
import { useAsk, type Ask } from "./questionClient";
import type { SpotAnswer } from "./question.worker";
import { ExplainBack } from "./Tutor";

export function SpotQuestion({ problem, terms, ask: injected, board = true }: { problem: Problem; terms: Terms; ask?: Ask; board?: boolean }) {
  const own = useAsk();
  const ask = injected ?? own;
  const id = useId();
  const { record } = useAttempt(problem);
  const spot = problem.spot!;
  const [choice, setChoice] = useState("");
  const [answer, setAnswer] = useState<SpotAnswer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const source = useMemo<ReadOnlySource | null>(() => (problem.start ? { kind: "graph", graph: problem.start } : null), [problem.start]);

  async function submit() {
    if (!choice) return;
    setBusy(true);
    setError(null);
    try {
      const a = await ask({ kind: "spot", problem, choice });
      setAnswer(a);
      record(a.correct);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The run failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6">
      {board && source && (
        <section aria-label="The design" className="overflow-hidden rounded-[10px] border border-grid-major bg-paper">
          <div className="h-72 md:h-96"><ReadOnlyLoader source={source} /></div>
        </section>
      )}
      <form
        aria-labelledby={`${id}-q`}
        className="rounded-[10px] border border-grid-major bg-paper p-4 sm:p-6"
        onSubmit={(e) => { e.preventDefault(); void submit(); }}
      >
        <div id={`${id}-q`} className="t-h3"><Prose md={spot.promptMd} terms={terms} /></div>
        <fieldset disabled={busy || answer !== null}>
          <legend className="sr-only">Choose one</legend>
          <div className="mt-4 grid gap-2">
            {spot.options.map((o) => (
              <label key={o.id} className={`t-ui flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 ${choice === o.id ? "border-accent bg-accent/[0.04]" : "border-grid-major hover:border-ink"}`}>
                <input type="radio" name={`${id}-opt`} value={o.id} checked={choice === o.id} onChange={() => setChoice(o.id)} className="mt-1 accent-[#004add]" />
                <span>{o.label}</span>
              </label>
            ))}
          </div>
          {!answer && (
            <button type="submit" disabled={!choice} className="mt-4 min-h-11 rounded-lg bg-accent px-5 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50">
              {busy ? "Running each option" : "Check my answer"}
            </button>
          )}
        </fieldset>
      </form>

      <div aria-live="polite" className="grid gap-4">
        {error && <p role="alert" className="t-ui text-bad">{error}</p>}
        {answer && (
          <section aria-labelledby={`${id}-r`} className="rounded-[10px] border-[1.5px] border-ink bg-paper p-4 sm:p-6">
            <h2 id={`${id}-r`} className={`t-h3 ${answer.correct ? "text-good" : "text-bad"}`}>{answer.correct ? "Right." : "Not this time."}</h2>
            <p className="t-ui mt-1 text-muted">Every option was run against this design. Here is what each one does.</p>
            <ul className="mt-4 grid gap-3">
              {[...answer.options].sort((a, b) => rank(a.id) - rank(b.id)).map((o) => {
                const isAnswer = o.id === answer.answer;
                const mine = o.id === choice;
                return (
                  <li key={o.id} className={`rounded-lg border p-3 ${isAnswer ? "border-good border-s-4" : mine ? "border-bad border-s-4" : "border-grid-major"}`}>
                    <p className="t-ui font-semibold">
                      {o.label}
                    </p>
                    <p className="t-caption mt-1 flex flex-wrap gap-x-3">
                      <span className={o.holds ? "text-good" : "text-bad"}>{o.holds ? "Holds" : "Does not happen"}</span>
                      {isAnswer && <span className="text-good">The answer</span>}
                      {mine && <span>Your pick</span>}
                    </p>
                    <div className="t-ui mt-2"><Prose md={o.whyMd} terms={terms} /></div>
                  </li>
                );
              })}
            </ul>
            {answer.notes.length > 0 && <ul className="t-caption mt-4">{answer.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          </section>
        )}
        {answer?.correct && <ExplainBack problemId={problem.id} trigger="solved" terms={terms} />}
      </div>
    </div>
  );

  // Your pick first, then the answer, then the rest in their order.
  function rank(optionId: string) {
    if (optionId === choice) return 0;
    if (answer && optionId === answer.answer) return 1;
    return 2 + spot.options.findIndex((o) => o.id === optionId);
  }
}
