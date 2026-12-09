"use client";
import { useMemo, useState } from "react";
import { createScenarioApi } from "./api";
import { BoardScreen } from "./BoardScreen";
import { BriefPanel } from "./BriefPanel";
import { ClarifyPanel } from "./ClarifyPanel";
import { Countdown } from "./Countdown";
import { EstimatePanel } from "./EstimatePanel";
import { StepRail } from "./StepRail";
import { canEnter, nextStep, showsBoard, STEP_LABEL, type Step } from "./steps";
import type { ScenarioView } from "./view";

// Blueprint paper: cool white with a fine grid. Lane d's tokens replace these literals when merged.
const PAPER = {
  backgroundColor: "#f7f9fc",
  backgroundImage: "linear-gradient(#dfe6f2 1px, transparent 1px), linear-gradient(90deg, #dfe6f2 1px, transparent 1px)",
  backgroundSize: "24px 24px",
} as const;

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
    <div className="fixed inset-0 z-50 flex flex-col" style={PAPER}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-300 bg-white/90 px-4 py-3">
        <StepRail current={step} submitted={submitted} onGo={go} />
        <div className="flex items-center gap-4">
          {remaining !== null && <span className="font-mono text-xs text-neutral-500">{remaining} AI sessions left today</span>}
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
        <main className="mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-4 py-10">
          <section className="border border-neutral-300 bg-white p-6 shadow-[0_1px_0_rgba(0,0,0,0.04)]">
            {step === "brief" && <BriefPanel scenario={scenario} onNext={next} />}
            {step === "clarify" && (
              <ClarifyPanel api={api} scenarioId={scenario.id} sessionId={sessionId} onSession={(id, r) => { setSessionId(id); setRemaining(r); }} />
            )}
            {step === "estimate" && <EstimatePanel api={api} scenario={scenario} values={values} onValues={setValues} />}
            {step !== "brief" && (
              <button type="button" onClick={next} className="mt-6 text-sm text-[#004add] underline underline-offset-4">Continue to {STEP_LABEL[nextStep(step)]}</button>
            )}
          </section>
        </main>
      )}
    </div>
  );
}
