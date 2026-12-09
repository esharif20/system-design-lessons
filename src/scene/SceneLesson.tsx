"use client";

// The chapter page shell for one scene: chips, stage, legend and controls, a named stepper, and the
// step panel with Back and Next. Layout per redesign spec §4; step text pattern per §6.
import { MotionConfig } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import CountUp from "@/src/ui/bits/CountUp";
import ElasticSlider from "@/src/ui/bits/ElasticSlider";
import { bindStep, fanoutMetrics, format, sliderPosition, sliderValue, type FanoutBase } from "./bind";
import { MAX_PACKETS, MAX_PACKETS_PHONE } from "./packets";
import { Scene } from "./Scene";
import { OP_COLOUR, OP_LABEL } from "./tones";
import type { Chip, Op, SceneSpec, StepState } from "./types";
import "./scene.css";

const TAG_LABEL = { setup: "Setup", problem: "Problem", solution: "Solution", insight: "Insight", recap: "Solution and recap" } as const;
const CALLOUT_LABEL = { key: "Key idea", good: "Good to know", watch: "Watch out" } as const;

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => { const m = matchMedia(query); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => matchMedia(query).matches,
    () => false,
  );
}

function LegendMark({ op }: { op: Op }) {
  const s = { stroke: "#14181f", strokeWidth: 1 };
  return (
    <svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden>
      {op === "read" && <circle r={4} fill={OP_COLOUR.read} {...s} />}
      {op === "write" && <rect x={-4} y={-4} width={8} height={8} fill={OP_COLOUR.write} {...s} />}
      {op === "fanout" && <path d="M0 -5L5 0L0 5L-5 0Z" fill={OP_COLOUR.fanout} {...s} />}
      {op === "reply" && <circle r={3.5} fill="#fff" stroke="#14181f" strokeWidth={2} />}
      {op === "fail" && <path d="M-4 -4L4 4M4 -4L-4 4" stroke={OP_COLOUR.fail} strokeWidth={2.5} />}
    </svg>
  );
}

function ChipView({ chip, reduced, lead }: { chip: Chip; reduced: boolean; lead: boolean }) {
  // Count up once when the value changes on a step change; never on first view or under reduced motion.
  const countable = chip.changed && !reduced && Number.isFinite(chip.raw) && /^[\d,]+$/.test(chip.value);
  return (
    <li className="scn-chip" data-level={chip.level} data-changed={chip.changed || undefined} data-lead={lead || undefined}>
      <span className="scn-chip-label">{chip.label}</span>
      <span className="scn-chip-value num">
        {chip.level === "bad" && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" aria-hidden><path d="M12 3 2 21h20L12 3Z" /><path d="M12 10v5M12 18h.01" /></svg>}
        {countable ? <CountUp key={`${chip.id}-${chip.value}`} from={Number.isFinite(chip.before) ? Math.round(chip.before!) : 0} to={Math.round(chip.raw)} separator="," duration={0.6} trigger="load" /> : chip.value}
      </span>
    </li>
  );
}

const Arrow = ({ dir }: { dir: "left" | "right" }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {dir === "left" ? <path d="M15 6l-6 6 6 6" /> : <path d="M9 6l6 6-6 6" />}
  </svg>
);

export function SceneLesson({ scene, base, chapterHref, chapterTitle }: { scene: SceneSpec; base: FanoutBase; chapterHref: string; chapterTitle: string }) {
  // Through useSyncExternalStore, so the server render (motion on) hydrates without a mismatch.
  const reducedPref = useMedia("(prefers-reduced-motion: reduce)");
  const isPhone = useMedia("(max-width: 639px)");
  const isWide = useMedia("(min-width: 1024px)");
  const [i, setI] = useState(0);
  const [audience, setAudience] = useState(10_000);
  const [paused, setPaused] = useState(false);
  const [replay, setReplay] = useState(0);
  const [whole, setWhole] = useState(false);
  const [pane, setPane] = useState(0);
  const [treeOpen, setTreeOpen] = useState(false);
  const reduced = reducedPref;

  // Steps without the slider show the plain load: no celebrity (an audience of 1).
  const plain = useMemo(() => fanoutMetrics(base, 1), [base]);
  const metrics = useMemo(() => fanoutMetrics(base, audience), [base, audience]);
  const steps = useMemo(() => {
    const out: StepState[] = [];
    scene.steps.forEach((s, k) => out.push(bindStep(s, s.control ? metrics : plain, out[k - 1])));
    return out;
  }, [scene, metrics, plain]);
  const step = steps[i];
  const prev = i > 0 ? steps[i - 1] : undefined;

  const go = useCallback((n: number) => {
    setI(Math.max(0, Math.min(steps.length - 1, n)));
    setWhole(false);
    setPane(0);
  }, [steps.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [role=slider]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowRight") { go(i + 1); e.preventDefault(); }
      else if (e.key === "ArrowLeft") { go(i - 1); e.preventDefault(); }
      else if (e.key === "r" || e.key === "R") setReplay((n) => n + 1);
      else if (e.key === " " && !t.closest("button, a")) { setPaused((p) => !p); e.preventDefault(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, i]);

  const focus = isPhone && !whole && step.camera.phoneFocus ? step.camera.phoneFocus : step.camera.focus;
  const maxPackets = isPhone ? MAX_PACKETS_PHONE : MAX_PACKETS;
  const common = { entities: scene.entities, links: scene.links, reduced, paused, replay, maxPackets };
  const next = steps[i + 1];

  const stage = step.panes ? (
    <div className="scn-panes" data-split={isWide || undefined}>
      {!isWide && (
        <div className="scn-tabs" role="tablist" aria-label="Design">
          {step.panes.map((p, k) => (
            <button key={p.label} type="button" role="tab" aria-selected={pane === k} className="scn-tab" onClick={() => setPane(k)}>{p.label}</button>
          ))}
        </div>
      )}
      {step.panes.map((p, k) => (isWide || pane === k) && (
        <figure key={p.label} className="scn-pane">
          {isWide && <figcaption className="scn-pane-label">{p.label}</figcaption>}
          <Scene {...common} maxPackets={Math.floor(maxPackets / 2)} view={p} focus={p.show} label={`${scene.title}: ${p.label}`} />
        </figure>
      ))}
    </div>
  ) : (
    <Scene {...common} view={step} focus={focus} previousShow={prev?.show} label={`${scene.title}, step ${i + 1}: ${step.title}`} />
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="scn-shell">
        <aside className="scn-tree" data-open={treeOpen || undefined} aria-label="Chapter">
          <div className="scn-tree-inner">
            <Link href={chapterHref} className="scn-tree-back">{chapterTitle}</Link>
            <p className="scn-tree-section">Scalability</p>
            <p className="scn-tree-scene">{scene.title}</p>
            <ol className="scn-tree-steps">
              {steps.map((s, k) => (
                <li key={s.id}>
                  <button type="button" aria-current={k === i ? "step" : undefined} data-done={k < i || undefined} onClick={() => { go(k); setTreeOpen(false); }}>
                    <span className="num">{k + 1}</span>{s.title}
                  </button>
                </li>
              ))}
            </ol>
            <p className="scn-tree-scene scn-tree-later">Percentiles</p>
            <p className="scn-tree-scene scn-tree-later">Tail and growth</p>
          </div>
        </aside>
        {treeOpen && <button type="button" className="scn-scrim" aria-label="Close chapter" onClick={() => setTreeOpen(false)} />}

        <section className="scn-main" aria-label="Diagram">
          <div className="scn-head">
            <button type="button" className="scn-tree-toggle" aria-expanded={treeOpen} onClick={() => setTreeOpen((o) => !o)}>Chapter</button>
            <h1 className="scn-title">{scene.title}</h1>
          </div>
          <ul className="scn-chips" aria-label="Numbers for this step">
            {step.chips.map((c, k) => <ChipView key={`${step.id}-${c.id}`} chip={c} reduced={reduced} lead={k === 0} />)}
          </ul>
          <div className="scn-stagebox">
            {stage}
            {isPhone && !step.panes && step.camera.phoneFocus && (
              <button type="button" className="scn-whole" aria-pressed={whole} onClick={() => setWhole((w) => !w)}>
                {whole ? "Focus" : "Whole system"}
              </button>
            )}
          </div>
          <div className="scn-controls">
            <ul className="scn-legend" aria-label="Legend">
              {scene.legend.map((op) => <li key={op}><LegendMark op={op} />{OP_LABEL[op]}</li>)}
              <li className="scn-legend-note">Packets illustrate; numbers come from the simulator.</li>
            </ul>
            <div className="scn-buttons">
              <button type="button" className="scn-btn" onClick={() => setReplay((n) => n + 1)} disabled={reduced} aria-keyshortcuts="R">Replay</button>
              <button type="button" className="scn-btn" onClick={() => setPaused((p) => !p)} aria-pressed={paused} disabled={reduced} aria-keyshortcuts="Space">{paused ? "Play" : "Pause"}</button>
            </div>
          </div>
          <ol className="scn-stepper" aria-label="Steps">
            {steps.map((s, k) => (
              <li key={s.id}>
                <button type="button" aria-current={k === i ? "step" : undefined} data-done={k < i || undefined} onClick={() => go(k)}>
                  <span className="scn-stepper-n num">{k + 1}</span>
                  <span className="scn-stepper-name">{s.name}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>

        <aside className="scn-panel" aria-live="polite" aria-label="Step">
          <div className="scn-panel-body">
            <p className="scn-step-meta"><span>Step <span className="num">{i + 1}</span> of <span className="num">{steps.length}</span></span><span className="scn-tag-pill" data-tag={step.tag}>{TAG_LABEL[step.tag]}</span></p>
            <h2 className="scn-step-title">{step.title}</h2>
            {step.card && (
              <div className="scn-card"><span className="scn-card-label">{step.card.label}</span><p>{step.card.text}</p></div>
            )}
            {step.body.map((p, k) => <p key={k} className="scn-step-text">{p}</p>)}
            {step.control && (
              <div className="scn-control">
                <span className="scn-control-label">{step.control.label}: <span className="num">{format(audience, "int")}</span></span>
                <ElasticSlider
                  startingValue={0}
                  maxValue={1000}
                  isStepped
                  stepSize={1}
                  value={Math.round(sliderPosition(step.control, audience) * 1000)}
                  onChange={(v) => setAudience(sliderValue(step.control!, v / 1000))}
                  valuePosition="none"
                  ariaLabel={step.control.label}
                  formatValue={(v) => `${format(sliderValue(step.control!, v / 1000), "int")} followers`}
                  rangeColor="var(--ink)"
                  thumb
                  style={{ width: "100%" }}
                />
                <span className="scn-control-scale num" aria-hidden><span>1</span><span>1,000</span><span>1,000,000</span></span>
              </div>
            )}
            <div className="scn-callout" data-kind={step.callout.kind}>
              <span className="scn-callout-label">{CALLOUT_LABEL[step.callout.kind]}</span>
              <p>{step.callout.text}</p>
            </div>
            <div className="scn-changed">
              <span className="scn-changed-label">What changed</span>
              <ul>
                {step.changed.map((c, k) => <li key={k} data-sign={c.sign}><span className="num" aria-hidden>{c.sign}</span><span className="sr-only">{c.sign === "+" ? "Added: " : c.sign === "−" ? "Removed: " : "Changed: "}</span>{c.text}</li>)}
              </ul>
            </div>
            <p className="scn-keys">← → step · R replay · Space pause</p>
          </div>
          <div className="scn-foot">
            <button type="button" className="scn-back" onClick={() => go(i - 1)} disabled={i === 0}><Arrow dir="left" />Back</button>
            {next ? (
              <button type="button" className="scn-next" onClick={() => go(i + 1)}>Next: {next.name}<Arrow dir="right" /></button>
            ) : (
              <Link className="scn-next" href={chapterHref}>Back to the chapter<Arrow dir="right" /></Link>
            )}
          </div>
        </aside>

        <nav className="scn-bottombar" aria-label="Step navigation">
          <button type="button" className="scn-back" onClick={() => go(i - 1)} disabled={i === 0} aria-label="Back"><Arrow dir="left" /><span>Back</span></button>
          <div className="scn-dots">
            <span className="scn-dots-row" aria-hidden>{steps.map((s, k) => <span key={s.id} data-on={k === i || undefined} data-done={k < i || undefined} />)}</span>
            <span className="scn-dots-name"><span className="num">{i + 1}/{steps.length}</span> {step.name}</span>
          </div>
          {next ? (
            <button type="button" className="scn-next" onClick={() => go(i + 1)} aria-label={`Next: ${next.name}`}><span>Next</span><Arrow dir="right" /></button>
          ) : (
            <Link className="scn-next" href={chapterHref}><span>Done</span><Arrow dir="right" /></Link>
          )}
        </nav>
      </div>
    </MotionConfig>
  );
}
