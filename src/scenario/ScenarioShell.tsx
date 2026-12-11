"use client";
import Link from "next/link";
import { primary } from "@/src/ui/Button";
import { useMemo, useState } from "react";
import { RevisitPills } from "./RevisitPills";
import { createScenarioApi } from "./api";
import { ModeSwitch } from "@/src/slices/ModeSwitch";
import { sliceHref } from "@/src/slices/route";
import { BoardScreen } from "./BoardScreen";
import { BriefPanel, Markdown } from "./BriefPanel";
import { ClarifyPanel } from "./ClarifyPanel";
import { MissedFacts } from "./MissedFacts";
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

// The header, the panes and the action bar share one edge padding (the chapter page's), so their
// left and right edges line up at every width.
const EDGE = "px-[clamp(16px,2.5vw,40px)]";
const CARD = "min-w-0 rounded-[10px] bg-paper p-5 sm:px-6 sm:py-[22px]";

// On a laptop-height screen the brief's rhythm tightens, so more of it sits above the action bar.
const SHORT_BRIEF = "lg:[@media(max-height:960px)]:py-3 lg:[@media(max-height:960px)]:[&_[data-brief-body]]:text-base lg:[@media(max-height:960px)]:[&_[data-brief-body]]:leading-normal lg:[@media(max-height:960px)]:[&_[data-brief-body]_p]:my-2 lg:[@media(max-height:960px)]:[&_section]:mt-2 lg:[@media(max-height:960px)]:[&_section]:leading-normal lg:[@media(max-height:960px)]:[&_section_p]:my-1 lg:[@media(max-height:960px)]:[&_section_ul]:my-1";

function HowThisGoes({ limitMin, byModel }: { limitMin: number; byModel: boolean }) {
  return (
    <div className="hidden lg:block">
      <h2 className="t-h2">How this goes</h2>
      <p className="t-ui mt-2 max-w-[34rem] text-muted">You have {limitMin} minutes. The clock starts when you press the button, and you can go back a step until you submit.</p>
      <ol className="t-ui mt-4 grid gap-x-6 @2xl:grid-flow-col @2xl:grid-cols-2 @2xl:grid-rows-[repeat(4,auto)] @4xl:grid-flow-row @4xl:grid-cols-1 @4xl:grid-rows-none">
        {STEPS.map((s, i) => (
          <li key={s} className="flex items-baseline gap-3 py-2">
            <span className="num w-5 shrink-0 text-sm text-muted">{i + 1}</span>
            <span><span className="font-semibold">{STEP_LABEL[s]}</span> <span className="text-muted">{byModel && s === "run" ? "Check what each operation costs." : STEP_HINT[s]}</span></span>
          </li>
        ))}
      </ol>
    </div>
  );
}

// Brief, Clarify and Estimate: the brief on the left; the workspace on the right, as the scene beside
// the step's task when there is room for both, so the pane is filled by columns, not long lines.
export function FlowPanes({ scenario, step, task }: { scenario: ScenarioView; step: Step; task?: React.ReactNode }) {
  return (
    <div className={`grid w-full flex-1 content-start gap-4 py-4 lg:content-stretch lg:grid-cols-[minmax(0,min(37rem,45%))_minmax(0,1fr)] ${EDGE}`}>
      {/* The brief stays beside the workspace from Clarify on, so the facts are never a click away. */}
      <section className={`${CARD} ${step === "brief" ? SHORT_BRIEF : ""} lg:flex lg:flex-col ${step === "brief" ? "lg:[justify-content:safe_center]" : "lg:justify-start"}`} aria-label="Brief" data-pane="brief">
        {step === "brief" ? <BriefPanel scenario={scenario} /> : (
          <details className="group lg:[&>summary]:hidden" open={typeof window !== "undefined" && window.innerWidth >= 1024}>
            <summary className="t-title flex min-h-11 cursor-pointer items-center justify-between">{scenario.title}<span aria-hidden className="text-muted group-open:rotate-180">▾</span></summary>
            <div className="t-ui mt-2 max-w-[34rem] leading-relaxed"><Markdown md={scenario.briefMd} />{scenario.contextMd && <div className="border-s-2 border-grid-major ps-3"><Markdown md={scenario.contextMd} /></div>}</div>
          </details>
        )}
      </section>
      <section className={`${CARD} @container`} aria-label={step === "brief" ? "How this goes" : STEP_LABEL[step]} data-pane="work">
        <div className="grid h-full content-start gap-6 @4xl:grid-cols-[minmax(0,1.5fr)_minmax(20rem,1fr)] @4xl:content-stretch">
          <LoadScene scenario={scenario} />
          <div className="min-w-0 @4xl:self-center">{step === "brief" ? <HowThisGoes limitMin={scenario.timeLimitMin} byModel={scenario.grading === "model"} /> : task}</div>
        </div>
      </section>
    </div>
  );
}

export function ScenarioShell({ scenario }: { scenario: ScenarioView }) {
  const api = useMemo(() => createScenarioApi(), []);
  const [step, setStep] = useState<Step>("brief");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);

  // One session per attempt, started by whichever step first needs the server.
  const ensureSession = async () => {
    if (sessionId) return sessionId;
    const s = await api.startSession(scenario.id);
    setSessionId(s.sessionId);
    setRemaining(s.remainingToday);
    return s.sessionId;
  };

  const go = (s: Step) => {
    if (!canEnter(s, step, submitted)) return;
    if (startedAt === null && s !== "brief") setStartedAt(Date.now());
    setStep(s);
  };
  const next = () => go(nextStep(step));

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#f3f5f9]">
      <header className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-grid-major bg-paper py-2 lg:grid-cols-[1fr_auto_1fr] ${EDGE}`}>
        {/* A slice (GH-93) has no chapter: it goes back to the slice list. */}
        {scenario.chapter === undefined ? (
          <Link href="/practice/slices" className="flex min-h-11 items-center justify-self-start text-sm font-medium text-accent underline-offset-4 hover:underline" aria-label="Leave the round and go back to the slices">← Slices</Link>
        ) : (
          <a href={`/books/${scenario.book}/${scenario.chapter}`} className="flex min-h-11 items-center justify-self-start text-sm font-medium text-accent underline-offset-4 hover:underline" aria-label="Leave the scenario and go back to the chapter">← Chapter</a>
        )}
        <div className="flex min-w-0 justify-center"><StepRail current={step} submitted={submitted} onGo={go} /></div>
        {/* Phones: the mode switch takes its own row, so the step rail keeps its width. */}
        <div className="flex items-center gap-3 justify-self-end max-sm:contents">
          {remaining !== null && <span className="t-caption hidden md:inline"><span className="num">{remaining}</span> AI {remaining === 1 ? "session" : "sessions"} left today</span>}
          {scenario.product && scenario.slice && (
            <div className="max-sm:order-last max-sm:col-span-3 max-sm:justify-self-end">
              <ModeSwitch mode="interview" interviewHref="#" buildHref={sliceHref(scenario.product.id, scenario.slice.id, { level: scenario.level, seed: scenario.variant?.seed, mode: "build" })} />
            </div>
          )}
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
              ensureSession,
              onSubmitted: (sid) => { if (sid) setSessionId(sid); setSubmitted(true); setStep("reveal"); },
            }}
          /></div>
      ) : null}
      {/* Draw, Run and Reveal: the step's way forward, in the same bar as the earlier steps. Reason's is
          Submit, in its panel; Review is the end. */}
      {showsBoard(step) && (step === "draw" || step === "run" || (step === "reveal" && submitted)) ? (
        <div className={`flex shrink-0 items-center justify-end gap-3 border-t border-grid-major bg-paper py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] ${EDGE}`}>
          <p className="t-caption me-auto hidden sm:block">{step === "draw" ? "Run it against the test cases when the design is ready." : step === "run" ? "Then say why it holds up, and submit." : "See the grade and talk it through."}</p>
          <button type="button" onClick={next} className={primary("md", "w-full sm:w-auto")}>Continue to {STEP_LABEL[nextStep(step)]}</button>
        </div>
      ) : null}
      {showsBoard(step) ? null : (
        <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <FlowPanes
            scenario={scenario}
            step={step}
            task={
              step === "clarify" ? <><ClarifyPanel api={api} scenarioId={scenario.id} sessionId={sessionId} onSession={(id, r) => { setSessionId(id); setRemaining(r); }} /><RevisitPills links={scenario.revisit} /></>
              : step === "estimate" ? <><EstimatePanel api={api} scenario={scenario} values={values} onValues={setValues} /><MissedFacts api={api} ensureSession={ensureSession} /></>
              : null
            }
          />
          {/* The one primary action stays in view, whatever the height of the screen. */}
          {/* The fade above it says there is more to scroll, rather than a line of text cut in half. */}
          <div className={`sticky bottom-0 flex justify-end border-t border-grid-major bg-paper py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] before:pointer-events-none before:absolute before:inset-x-0 before:bottom-full before:h-10 before:bg-gradient-to-t before:from-[#f3f5f9] before:to-transparent ${EDGE}`}>
            <button type="button" onClick={next} className={primary("lg", "w-full sm:w-auto")}>
              {step === "brief" ? "Start the clock" : `Continue to ${STEP_LABEL[nextStep(step)]}`}
            </button>
          </div>
        </main>
      )}
    </div>
  );
}
