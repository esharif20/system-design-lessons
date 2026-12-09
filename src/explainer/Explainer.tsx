"use client";

import { useCallback, useEffect, useState } from "react";
import type { DiagramData } from "./data";
import { EndCards, type ScenarioCard } from "./EndCards";
import type { Explainer as ExplainerData, Terms } from "./parse";
import { Prose } from "./Prose";
import { STEPS, type View } from "./steps";
import { FanoutDiagram } from "./diagrams/FanoutDiagram";
import { GrowthDiagram } from "./diagrams/GrowthDiagram";
import { LoadDiagram } from "./diagrams/LoadDiagram";
import { HistogramDiagram, SortedDiagram } from "./diagrams/PercentilesDiagram";
import { TailDiagram } from "./diagrams/TailDiagram";

// Which step shows each `<Diagram id>` placeholder in the prose.
const DIAGRAM_STEP: Record<string, View> = { "load-parameters": "load", percentiles: "sorted", fanout: "amplification" };

function Stage({ view, d }: { view: View; d: DiagramData }) {
  const lp = d["load-parameters"];
  switch (view) {
    case "load": return <LoadDiagram operations={lp.operations} />;
    case "fanout": return <FanoutDiagram key="fanout" fanout={lp.fanout} readsPerSecond={lp.operations[0].perSecond} withCelebrity={false} />;
    case "hybrid": return <FanoutDiagram key="hybrid" fanout={lp.fanout} readsPerSecond={lp.operations[0].perSecond} withCelebrity />;
    case "sorted": return <SortedDiagram times={d.percentiles.responseTimesMs} />;
    case "histogram": return <HistogramDiagram key="histogram" allowSlow={false} />;
    case "slow": return <HistogramDiagram key="slow" allowSlow />;
    case "amplification": return <TailDiagram slowShare={d.fanout.slowShare} calls={d.fanout.calls} />;
    case "growth": return <GrowthDiagram />;
  }
}

export function Explainer({ explainer, diagrams, terms, scenarios, initialStep = 0 }: { explainer: ExplainerData; diagrams: DiagramData; terms: Terms; scenarios: ScenarioCard[]; initialStep?: number }) {
  const [step, setStep] = useState(Math.min(Math.max(initialStep, 0), STEPS.length - 1));
  const go = useCallback((i: number) => setStep(Math.min(STEPS.length - 1, Math.max(0, i))), []);

  // Left and right arrows move between steps (up and down keep scrolling the page), except while a slider or field has focus (they belong to it).
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      if (e.key === "ArrowRight") { e.preventDefault(); setStep((s) => Math.min(STEPS.length - 1, s + 1)); }
      if (e.key === "ArrowLeft") { e.preventDefault(); setStep((s) => Math.max(0, s - 1)); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const cur = STEPS[step];
  const section = explainer.sections[cur.section];
  const stepOf = (id: string) => Math.max(0, STEPS.findIndex((s) => s.id === DIAGRAM_STEP[id]));

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-10">
      <header className="mb-8">
        <p className="num text-sm text-muted">Chapter 1</p>
        <h1 className="mt-1 text-4xl font-bold tracking-[-0.03em]">{explainer.title}<span className="text-accent">.</span></h1>
      </header>

      <div className="grid gap-6 lg:grid-cols-[200px_minmax(0,1fr)_320px]">
        <nav aria-label="Chapter sections" className="lg:sticky lg:top-24 lg:self-start">
          <ol className="space-y-1 text-sm">
            {explainer.sections.map((s, i) => (
              <li key={s.id}>
                <button type="button" onClick={() => go(STEPS.findIndex((x) => x.section === i))} aria-current={i === cur.section ? "step" : undefined}
                  className={`w-full border-l-2 px-3 py-2 text-left transition-colors ${i === cur.section ? "border-accent bg-accent/5 font-medium" : "border-grid-major text-muted hover:text-ink"}`}>
                  {s.title}
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <div className="min-w-0 space-y-6">
          <section className="box paper-grid p-5" aria-label="Diagram stage" aria-live="polite">
            <h2 className="mb-4 text-lg">{cur.title}</h2>
            <div className="bg-paper/90 p-4"><Stage key={cur.id} view={cur.id} d={diagrams} /></div>
          </section>
          <article className="max-w-prose overflow-x-clip">
            <h2 className="mb-3 text-2xl">{section.title}</h2>
            <Prose blocks={section.blocks} terms={terms} stepOf={stepOf} onStep={go} />
          </article>
        </div>

        <aside aria-label="Steps" className="lg:sticky lg:top-24 lg:self-start">
          <ol className="space-y-2">
            {STEPS.map((s, i) => (
              <li key={s.id} className={`border ${i === step ? "border-accent" : "border-grid-major"}`}>
                <button type="button" onClick={() => go(i)} aria-current={i === step ? "step" : undefined} className="flex w-full items-baseline gap-3 px-3 py-2 text-left">
                  <span className={`num text-sm ${i === step ? "text-accent" : "text-muted"}`}>{String(i + 1).padStart(2, "0")}</span>
                  <span className={`text-sm ${i === step ? "font-medium" : "text-muted"}`}>{s.title}</span>
                </button>
                {i === step && (
                  <div className="space-y-3 px-3 pb-3 pl-11 text-sm">
                    <p>{s.text}</p>
                    <p className="border-l-2 border-accent bg-accent/5 p-2"><span className="num block text-[11px] uppercase text-accent">Key idea</span>{s.keyIdea}</p>
                  </div>
                )}
              </li>
            ))}
          </ol>
          <div className="mt-3 flex items-center justify-between text-sm">
            <button type="button" onClick={() => go(step - 1)} disabled={step === 0} className="border border-ink px-3 py-1 disabled:opacity-30">Back</button>
            <span className="num text-xs text-muted">← → to move</span>
            <button type="button" onClick={() => go(step + 1)} disabled={step === STEPS.length - 1} className="border border-ink bg-ink px-3 py-1 text-paper disabled:opacity-30">Next</button>
          </div>
        </aside>
      </div>

      {scenarios.length > 0 && (
        <section className="mt-16">
          <h2 className="mb-4 text-2xl">Now design one</h2>
          <EndCards scenarios={scenarios} />
        </section>
      )}
    </div>
  );
}
