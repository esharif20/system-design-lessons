"use client";
import { useMemo, useState } from "react";
import { createScenarioApi } from "./api";
import { BoardScreen } from "./BoardScreen";
import { BriefPanel, Markdown } from "./BriefPanel";
import { ClarifyPanel } from "./ClarifyPanel";
import { Countdown } from "./Countdown";
import { LoadScene } from "./LoadScene";
import { EstimatePanel } from "./EstimatePanel";
import { StepRail } from "./StepRail";
import { canEnter, nextStep, showsBoard, STEP_LABEL, STEPS, type Step } from "./steps";

const STEP_HINT: Record<Step, string> = {
  brief: "Read what the client wants.",
  clarify: "Ask what the brief leaves out.",
  estimate: "Work out the load and storage.",
  draw: "Build the design on the board.",
  run: "Test it against the load.",
  reason: "Say why you chose it, then submit.",
  reveal: "Compare with three reference designs.",
  review: "Talk it through with the reviewer and see your grade.",
};
import type { ScenarioView } from "./view";

export function ScenarioShell({ scenario }: { scenario: ScenarioView }) {
  const api = useMemo(() => createScenarioApi(), []);
  const [step, setStep] = useState<Step>("brief");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);

  const go = (s: Step) => {
    if (!canEnter(s, step, submitted)) return;
    if (startedAt === null && s !== "brief") setStartedAt(Date.now());
    setStep(s);
  };
  const next = () => go(nextStep(step));

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#f3f5f9]">
      <header className="flex items-center justify-between gap-3 border-b border-neutral-200 bg-white px-3 py-2">
        <a href={`/books/${scenario.book}/${scenario.chapter}`} className="flex min-h-11 shrink-0 items-center text-sm font-medium text-[#004add] underline-offset-4 hover:underline" aria-label="Leave the scenario and go back to the chapter">← Chapter</a>
        <StepRail current={step} submitted={submitted} onGo={go} />
        <div className="flex shrink-0 items-center gap-3">
          {remaining !== null && <span className="hidden font-mono text-xs text-neutral-500 md:inline">{remaining} AI sessions left today</span>}
          <Countdown startedAt={startedAt} limitMin={scenario.timeLimitMin} />
        </div>
      </header>
      {showsBoard(step) ? (
        <div className="flex min-h-0 flex-1"><BoardScreen
            scenario={scenario}
            step={step}
            port={{
              api,
              sessionId,
              estimates: values,
              submitted,
              ensureSession: async () => {
                if (sessionId) return sessionId;
                const s = await api.startSession(scenario.id);
                setSessionId(s.sessionId);
                setRemaining(s.remainingToday);
                return s.sessionId;
              },
              onSubmitted: (sid) => { if (sid) setSessionId(sid); setSubmitted(true); setStep("reveal"); },
            }}
          /></div>
      ) : (
        <main className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#f3f5f9]">
          <div className="mx-auto grid w-full max-w-[1600px] flex-1 content-start gap-4 p-4 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)] lg:p-6">
            {/* The brief stays beside the workspace from Clarify on, so the facts are never a click away. */}
            <section className={`rounded-[10px] bg-white p-5 sm:p-6 `} aria-label="Brief">
              {step === "brief" ? <><BriefPanel scenario={scenario} /><div className="mt-5 max-w-[34rem] lg:hidden"><LoadScene scenario={scenario} /></div></> : (
                <details className="group lg:[&>summary]:hidden" open={typeof window !== "undefined" && window.innerWidth >= 1024}>
                  <summary className="flex min-h-11 cursor-pointer items-center justify-between text-base font-semibold">{scenario.title}<span aria-hidden className="text-neutral-500 group-open:rotate-180">▾</span></summary>
                  <div className="mt-2 text-[15px] leading-relaxed"><Markdown md={scenario.briefMd} /></div>
                </details>
              )}
            </section>
            {step === "brief" && (
              <section className="hidden min-w-0 rounded-[10px] bg-white p-6 lg:block" aria-label="How this goes">
                <div className="mb-5 max-w-[34rem]"><LoadScene scenario={scenario} /></div>
                <h2 className="font-[family-name:var(--font-display)] text-[1.625rem] font-normal leading-tight tracking-[-0.015em]">How this goes</h2>
                <p className="mt-1 max-w-[34rem] text-[15px] text-neutral-600">You have {scenario.timeLimitMin} minutes. The clock starts when you press the button, and you can go back a step until you submit.</p>
                <ol className="mt-4 grid max-w-[34rem] gap-1">
                  {STEPS.map((s, i) => (
                    <li key={s} className="flex items-baseline gap-3 rounded-lg px-2 py-2 text-[15px]">
                      <span className="w-5 font-mono text-sm tabular-nums text-neutral-500">{i + 1}</span>
                      <span><span className="font-semibold">{STEP_LABEL[s]}</span> <span className="text-neutral-600">{STEP_HINT[s]}</span></span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {step !== "brief" && (
              <section className="min-w-0 rounded-[10px] bg-white p-5 sm:p-6">
                <div className="mb-5"><LoadScene scenario={scenario} /></div>
                {step === "clarify" && <ClarifyPanel api={api} scenarioId={scenario.id} sessionId={sessionId} onSession={(id, r) => { setSessionId(id); setRemaining(r); }} />}
                {step === "estimate" && <EstimatePanel api={api} scenario={scenario} values={values} onValues={setValues} />}
              </section>
            )}
          </div>
          {/* The one primary action stays in view, whatever the height of the screen. */}
          <div className="sticky bottom-0 border-t border-neutral-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <div className="mx-auto flex w-full max-w-[1600px] justify-end">
              <button type="button" onClick={next} className="min-h-11 w-full rounded-xl bg-[#004add] px-6 text-base font-semibold text-white shadow-[2px_2px_0_#14181f] transition-transform duration-150 ease-out active:scale-[0.97] sm:w-auto">
                {step === "brief" ? "Start the clock" : `Continue to ${STEP_LABEL[nextStep(step)]}`}
              </button>
            </div>
          </div>
        </main>
      )}
    </div>
  );
}
