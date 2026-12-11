"use client";
// The practice tutor (GH-68), on GH-67's routes. "I'm stuck" climbs the hint ladder one rung at a time;
// the ceiling is the server's, and rung 5 (the answer) comes only from an explicit "Show me".
// Explain-back asks why, after a missed prediction or a solve, and says which points were covered:
// never a score.
import { useId, useState } from "react";
import { citation, type Terms } from "@/src/explainer/parse";
import { signIn } from "@/src/ui/auth";
import { Prose } from "./Prose";
import { tutorBlocked, useTutor } from "./tutorClient";
import { EXPLAIN_MAX, TUTOR_LIMITS, type ExplainTrigger, type TutorDesign, type TutorExplainResponse, type TutorHintResponse, type TutorPrediction } from "./tutorTypes";

const RUNG_NAME: Record<number, string> = {
  1: "Where to look",
  2: "The idea that applies",
  3: "A question to answer",
  4: "A first step",
  5: "The approach",
};

function Blocked({ error }: { error: unknown }) {
  const d = tutorBlocked(error);
  return (
    <div role="alert" className="rounded-lg border border-accent bg-paper p-3">
      <p className="t-ui font-semibold">{d.title}</p>
      <p className="t-ui mt-1 text-muted">{d.body}</p>
      {d.signIn && (
        <button type="button" onClick={() => void signIn()} className="mt-2 min-h-11 rounded-lg border border-accent px-3 text-sm font-medium text-accent">Sign in with GitHub</button>
      )}
    </div>
  );
}

// The server works out the ceiling from the designs it has run for this attempt, so no run count is sent.
// `onRung` hears each rung reached, so the attempt can be recorded with the hints it took.
export function StuckButton({ problemId, design, values, terms, onRung }: { problemId: string; design: () => TutorDesign | null; values?: Record<string, number>; terms: Terms; onRung?: (rung: number) => void }) {
  const session = useTutor();
  const id = useId();
  const [hints, setHints] = useState<TutorHintResponse[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const last = hints[hints.length - 1];
  const hintsLeft = last?.hintsLeft ?? TUTOR_LIMITS.hintsPerAttempt;
  const atCeiling = !!last && last.rung >= last.ceiling;
  const shown = last?.rung === 5;
  if (!session) return null;

  async function ask(showMe: boolean) {
    if (!session) return;
    const d = design();
    if (!d) return setError(new Error("Put something on the board first: the tutor reads your design."));
    setBusy(true);
    setError(null);
    try {
      const sessionId = await session.ensure();
      const h = await session.api.hint({ sessionId, problemId, design: d, ...(values && Object.keys(values).length ? { values } : {}), ...(showMe ? { showMe: true } : {}) });
      setHints((x) => [...x, h]);
      onRung?.(h.rung);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-h`} className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`${id}-h`} className="t-title">Stuck?</h2>
        {last && <p className="t-caption num">Hint {last.rung} of {last.ceiling} · {hintsLeft} left this attempt</p>}
      </div>
      {hints.length > 0 && (
        <ol className="grid gap-3">
          {hints.map((h, i) => (
            <li key={i} className={`border-s-4 ps-3 ${h.rung === 5 ? "border-ink" : "border-accent"}`}>
              <strong className="t-label block">{RUNG_NAME[h.rung]}</strong>
              <div className="t-ui"><Prose md={h.hintMd} terms={terms} /></div>
              {h.cites && h.cites.length > 0 && <p className="t-caption mt-1">{h.cites.map((c) => citation(c as Parameters<typeof citation>[0])).join("; ")}</p>}
            </li>
          ))}
        </ol>
      )}
      {error !== null && (error instanceof Error && !("code" in error) ? <p role="alert" className="t-ui text-bad">{error.message}</p> : <Blocked error={error} />)}
      <div className="flex flex-wrap items-center gap-3">
        {!shown && (
          <button type="button" onClick={() => void ask(false)} disabled={busy || hintsLeft <= 0 || atCeiling} className="min-h-11 rounded-lg border border-accent bg-paper px-4 text-sm font-semibold text-accent hover:bg-accent/[0.05] disabled:opacity-50">
            {busy ? "Thinking" : hints.length ? "Another hint" : "I’m stuck"}
          </button>
        )}
        {!shown && hints.length > 0 && (
          <button type="button" onClick={() => void ask(true)} disabled={busy || hintsLeft <= 0} className="min-h-11 rounded-lg border border-grid-major px-4 text-sm font-medium text-ink hover:border-ink disabled:opacity-50">
            Show me the approach
          </button>
        )}
      </div>
      {atCeiling && !shown && hintsLeft > 0 && <p className="t-caption">That is as far as the hints go for now. Run your design again or give it a couple of minutes for the next one, or ask to be shown the approach.</p>}
      {hintsLeft <= 0 && <p className="t-caption">No hints left on this attempt.</p>}
      {!hints.length && error === null && <p className="t-caption">Each hint goes one step further: where to look, the idea, a question, a first step. The answer itself only if you ask.</p>}
    </section>
  );
}

const PROMPT: Record<ExplainTrigger, string> = {
  prediction_missed: "Your guess was a long way off. In a sentence or two, why do you think the real number came out as it did?",
  solved: "It works. In a sentence or two, why does your design meet the requirements?",
};

// The server checks the trigger against `design` (it must pass for "solved"), and for a missed
// prediction against the guess, so both are sent with the learner's words.
export function ExplainBack({ problemId, trigger, design, values, prediction, terms }: { problemId: string; trigger: ExplainTrigger; design: TutorDesign; values?: Record<string, number>; prediction?: TutorPrediction; terms: Terms }) {
  const session = useTutor();
  const id = useId();
  const [text, setText] = useState("");
  const [result, setResult] = useState<TutorExplainResponse | null>(null);
  const [sent, setSent] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const left = TUTOR_LIMITS.explainsPerAttempt - sent;
  const trimmed = text.trim();
  if (!session) return null;

  async function submit() {
    if (!session || !trimmed || trimmed.length > EXPLAIN_MAX) return;
    setBusy(true);
    setError(null);
    try {
      const sessionId = await session.ensure();
      setResult(await session.api.explain({ sessionId, problemId, trigger, design, ...(values && Object.keys(values).length ? { values } : {}), ...(prediction ? { prediction } : {}), text: trimmed }));
      setSent((n) => n + 1);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-h`} className="grid gap-3">
      <h2 id={`${id}-h`} className="t-title">Explain it back</h2>
      <form className="grid gap-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label htmlFor={`${id}-t`} className="t-ui">{PROMPT[trigger]}</label>
        <textarea
          id={`${id}-t`} rows={3} maxLength={EXPLAIN_MAX} value={text} onChange={(e) => setText(e.target.value)}
          className="w-full rounded-lg border border-grid-major bg-paper px-3 py-2 text-base sm:text-sm"
        />
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy || !trimmed || left <= 0} className="min-h-11 rounded-lg bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50">
            {busy ? "Reading" : result ? "Try again" : "Check my explanation"}
          </button>
          <span className="t-caption num">{text.length}/{EXPLAIN_MAX}</span>
        </div>
      </form>
      {error !== null && <Blocked error={error} />}
      {result && (
        <div aria-live="polite" className="grid gap-2">
          <ul className="grid gap-1" aria-label="Points">
            {result.points.map((p, i) => (
              // A point the server hides (null) is one the learner has not reached yet: named, it would give the answer away.
              <li key={p.point ?? `hidden-${i}`} className="t-ui flex gap-2">
                <span aria-hidden className={p.covered ? "text-good" : "text-muted"}>{p.covered ? "✓" : "○"}</span>
                {p.point === null ? <span className="text-muted">One more idea to find</span> : <span>{p.point}<span className="sr-only">{p.covered ? ": covered" : ": not yet"}</span></span>}
              </li>
            ))}
          </ul>
          <div className="t-ui border-s-4 border-accent ps-3"><Prose md={result.nudgeMd} terms={terms} /></div>
        </div>
      )}
      {left <= 0 && <p className="t-caption">That was the last explanation for this attempt.</p>}
    </section>
  );
}
