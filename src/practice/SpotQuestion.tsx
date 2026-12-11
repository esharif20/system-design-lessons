"use client";
// "Spot the failure" (GH-64): the start design, read-only, with the question and its options in the
// workspace's bar. Choosing runs every option's claim, so each holds-or-breaks line quotes the run's
// own numbers.
import { useId, useMemo, useState } from "react";
import type { Problem } from "@/src/contracts";
import type { Terms } from "@/src/explainer/parse";
import { ReadOnlyLoader } from "@/src/scenario/ReadOnlyLoader";
import type { ReadOnlySource } from "@/src/scenario/ReadOnlyBoard";
import { useAttempt } from "./attempts";
import { Prose } from "./Prose";
import { useAsk, type Ask } from "./questionClient";
import type { SpotAnswer } from "./question.worker";
import { frameFor } from "./workspace/parts";
import { RunButton } from "./workspace/RunBar";
import { useWorkspace, Workspace, type Frame } from "./workspace/Workspace";

export function SpotQuestion({ problem, terms, ask: injected, board = true, frame }: { problem: Problem; terms: Terms; ask?: Ask; board?: boolean; frame?: Frame }) {
  const ws = useWorkspace();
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
      ws.setPhone("result");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The run failed.");
    } finally {
      setBusy(false);
    }
  }

  const bar = (
    <form aria-labelledby={`${id}-q`} className="grid gap-3 px-4 py-3" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div id={`${id}-q`} className="t-title"><Prose md={spot.promptMd} terms={terms} /></div>
      <fieldset disabled={busy || answer !== null} className="flex flex-wrap items-end gap-3">
        <legend className="sr-only">Choose one</legend>
        <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          {spot.options.map((o) => (
            <label key={o.id} className={`t-ui inline-flex min-h-9 cursor-pointer items-center rounded-full border px-3 py-1 transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-accent pointer-coarse:min-h-11 motion-reduce:transition-none ${choice === o.id ? "border-accent bg-(--accent-tint) font-medium text-accent" : "border-grid-major text-ink hover:border-ink"}`}>
              <input type="radio" name={`${id}-opt`} value={o.id} checked={choice === o.id} onChange={() => setChoice(o.id)} className="sr-only" />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
        {!answer && <RunButton onRun={() => void submit()} busy={busy} ran={false} disabled={!choice} label={busy ? "Running each option" : "Check my answer"} />}
      </fieldset>
    </form>
  );

  const drawer = error ? (
    <p role="alert" className="t-ui border-t border-grid-major px-5 py-3 text-bad">{error}</p>
  ) : answer ? (
    <section aria-labelledby={`${id}-r`} className="flex min-h-0 flex-1 flex-col border-t-2 border-ink bg-paper">
      <div className="shrink-0 px-5 py-3">
        <h2 id={`${id}-r`} className={`t-title ${answer.correct ? "text-good" : "text-bad"}`}>{answer.correct ? "Right." : "Not this time."}</h2>
        <p className="t-caption">Every option was run against this design. Here is what each one does.</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-grid-major px-5">
      <ul>
        {[...answer.options].sort((a, b) => rank(a.id) - rank(b.id)).map((o) => {
          const isAnswer = o.id === answer.answer;
          const mine = o.id === choice;
          return (
            <li key={o.id} className="grid gap-1 border-b border-grid-major py-3 last:border-b-0">
              <p className="t-ui flex flex-wrap items-baseline gap-x-3">
                <span className="font-semibold">{o.label}</span>
                <span className={`t-caption ${o.holds ? "text-good" : "text-bad"}`}>{o.holds ? "Holds" : "Does not happen"}</span>
                {isAnswer && <span className="t-caption text-good">The answer</span>}
                {mine && <span className="t-caption text-ink">Your pick</span>}
              </p>
              <div className="t-ui max-w-[72ch]"><Prose md={o.whyMd} terms={terms} /></div>
            </li>
          );
        })}
      </ul>
      {answer.notes.length > 0 && <p className="t-caption pb-3">{answer.notes.join(" ")}</p>}
      </div>
    </section>
  ) : busy ? (
    <section aria-label="Results" className="border-t-2 border-ink bg-paper px-5 py-4"><p className="t-ui text-muted" aria-live="polite">Running each option against the design</p></section>
  ) : undefined;

  return (
    <Workspace
      frame={frame ?? frameFor(problem)}
      ws={ws}
      board={board && source ? <div className="absolute inset-0"><ReadOnlyLoader source={source} /></div> : <p className="t-ui p-6 text-muted">Answer from the brief.</p>}
      bar={bar}
      drawer={drawer}
      resultEmpty="Choose an answer under the design, then check it."
    />
  );

  // Your pick first, then the answer, then the rest in their order.
  function rank(optionId: string) {
    if (optionId === choice) return 0;
    if (answer && optionId === answer.answer) return 1;
    return 2 + spot.options.findIndex((o) => o.id === optionId);
  }
}
