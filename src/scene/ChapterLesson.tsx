"use client";

// The chapter page: a tree of every section and step, the stage with its chips, legend, controls and
// the current section's stepper, and the step panel with Back and Next. Layout per redesign spec §4;
// step pattern per §6. lesson.md gives the order; scene blocks take over the steps they cover.
import { MotionConfig } from "motion/react";
import { Fragment, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { EndCards, type ScenarioCard } from "@/src/explainer/EndCards";
import { PracticeChip } from "@/src/explainer/PracticeChip";
import type { Try } from "@/src/explainer/links";
import { TermHover } from "@/src/explainer/TermHover";
import { segments, type Terms } from "@/src/explainer/parse";
import CountUp from "@/src/ui/bits/CountUp";
import Counter from "@/src/ui/bits/Counter";
import ElasticSlider from "@/src/ui/bits/ElasticSlider";
import { bindStep, format, sliderPosition, sliderValue } from "./bind";
import { phoneFocusOf, phoneView } from "./camera";
import { CHAPTERS } from "./chapters";
import { chapterItems } from "./chapter";
import { sentences, type LessonSection } from "./lesson";
import { panesFitStacked } from "./fit";
import { maskStep, PredictPanel, usePredictions } from "./Predict";
import { applyWhatIf, WhatIfControl, WhatIfShowing } from "./WhatIf";
import { measureTextWidth, offStageTags, offStageCounts } from "./labels";
import { MAX_PACKETS, MAX_PACKETS_PHONE } from "./packets";
import { ChartView } from "./primitives/chart";
import { Scene } from "./Scene";
import { TimeBars } from "./TimeBars";
import { legendOps } from "./legend";
import { OP_COLOUR, OP_LABEL } from "./tones";
import type { Chip, Op, SliderSpec, StepState } from "./types";
import { useMoreBelow } from "./useMoreBelow";
import "./scene.css";

const TAG_LABEL = { setup: "Setup", problem: "Problem", solution: "Solution", insight: "Insight", recap: "Recap" } as const;
const CALLOUT_LABEL = { key: "Key idea", good: "Good to know", watch: "Watch out" } as const;

const SPEED_KEY = "sdm.scene.speed";
type Speed = 0.5 | 1 | 2;
const speedListeners = new Set<() => void>();
const readSpeed = (): Speed => {
  try {
    const raw = Number(window.localStorage.getItem(SPEED_KEY));
    return raw === 0.5 || raw === 2 ? raw : 1;
  } catch {
    return 1;
  }
};
const writeSpeed = (next: Speed) => {
  try { window.localStorage.setItem(SPEED_KEY, String(next)); } catch { /* ignore private-mode quota */ }
  for (const cb of speedListeners) cb();
};
const subscribeSpeed = (cb: () => void) => {
  speedListeners.add(cb);
  const onStorage = (e: StorageEvent) => { if (e.key === SPEED_KEY) cb(); };
  window.addEventListener("storage", onStorage);
  return () => { speedListeners.delete(cb); window.removeEventListener("storage", onStorage); };
};

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => { const m = matchMedia(query); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
    () => matchMedia(query).matches,
    () => false,
  );
}

// The stepper shows names only when each fits its pill in at most two lines at the narrowest desktop
// stage (about 600px); otherwise numbers only, with names in the tree and on the Next button.
const STEPPER_W = 600;
export function stepperDense(names: string[]): boolean {
  const room = STEPPER_W / names.length - 4 - 48; // gap, then padding, number disc and its gap
  return names.some((n) => {
    const words = n.split(/\s+/);
    if (words.some((w) => measureTextWidth(w, 13, false, true) > room)) return true;
    return measureTextWidth(n, 13, false, true) > room * 1.8;
  });
}

// Punctuation that belongs to the word before it. A term is an inline-block, so without help a line
// can break between "throughput" and its colon and start the next line with ":".
const TRAILING = /^[:;,.!?)\]…’”]+/;

// Inline code in lesson text: `db_set` becomes <code>, never literal backticks.
export function withCode(text: string): React.ReactNode[] {
  return text.split(/`([^`]+)`/).map((part, i) => (i % 2 ? <code key={i} className="scn-code">{part}</code> : part)).filter((x) => x !== "");
}

// The prose with its book terms. A term and the punctuation right after it share one nowrap span.
export function Rich({ text, terms }: { text: string; terms: Terms }) {
  const segs = segments(text, terms);
  return (
    <>
      {segs.map((s, i) => {
        if (s.kind === "text") {
          const before = segs[i - 1];
          const glued = before?.kind === "term" ? s.text.match(TRAILING)?.[0].length ?? 0 : 0;
          return <Fragment key={i}>{withCode(s.text.slice(glued))}</Fragment>;
        }
        const after = segs[i + 1];
        const tail = after?.kind === "text" ? after.text.match(TRAILING)?.[0] : undefined;
        const term = <TermHover text={s.text} term={s.term} />;
        return tail ? <span key={i} className="scn-term-glue">{term}{tail}</span> : <Fragment key={i}>{term}</Fragment>;
      })}
    </>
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

const Warn = ({ size = 13 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" aria-hidden><path d="M12 3 2 21h20L12 3Z" /><path d="M12 10v5M12 18h.01" /></svg>
);

function ChipView({ chip, reduced, lead, masked, revealed }: { chip: Chip; reduced: boolean; lead: boolean; masked?: boolean; revealed?: boolean }) {
  // Count up once when the value changes on a step change; never on first view or under reduced motion.
  const countable = chip.changed && !reduced && Number.isFinite(chip.raw) && /^[\d,]+$/.test(chip.value);
  return (
    <li className="scn-chip" data-level={chip.level} data-changed={chip.changed || undefined} data-lead={lead || undefined} data-masked={masked || undefined} data-revealed={revealed || undefined}>
      <span className="scn-chip-label">{chip.label}</span>
      <span className="scn-chip-value num">
        {chip.level === "bad" && <Warn />}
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

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 0 }); // "30M", not en-GB's "30m"

export const URL_SETTLE_MS = 300;

// "Packets illustrate. The rest…" -> "The rest…", for a step with no packets on stage.
export const stripPackets = (t: string): string => {
  const r = t.replace(/^Packets illustrate[.;:,]\s*/i, "");
  return r.charAt(0).toUpperCase() + r.slice(1);
};

export function ChapterLesson({ chapter, sections, terms, title, scenarios = [], tries = {}, startAt }: {
  chapter: string; // "ddia-1e/1"
  sections: LessonSection[];
  terms: Terms;
  title: string;
  scenarios?: ScenarioCard[]; // practice, offered at the end of the chapter
  tries?: Record<string, Try[]>; // small problems, by lesson step id
  startAt?: string;
}) {
  const outline = CHAPTERS[chapter];
  // Neon labs #5: the step text and the chapter tree fade at the foot while more sits below.
  const panelMore = useMoreBelow<HTMLDivElement>();
  const treeMore = useMoreBelow<HTMLElement>();
  const items = useMemo(() => chapterItems(sections, outline.blocks), [sections, outline]);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const isPhone = useMedia("(max-width: 639px)");
  const isWide = useMedia("(min-width: 1024px)");
  const [i, setI] = useState(() => Math.max(0, items.findIndex((x) => x.key === startAt)));
  // One value per slider, keyed "<block>:<control id>": a block may hold steps with different sliders.
  const [sliders, setSliders] = useState<Record<string, number>>({});
  const sliderOf = (bi: number, c?: SliderSpec): number => (c ? sliders[`${bi}:${c.id}`] ?? c.start ?? outline.blocks[bi].slider ?? 1 : outline.blocks[bi].base ?? 1);
  const [paused, setPaused] = useState(false);
  const [replay, setReplay] = useState(0);
  const speed = useSyncExternalStore<Speed>(subscribeSpeed, readSpeed, () => 1);
  const cycleSpeed = () => writeSpeed(speed === 0.5 ? 1 : speed === 1 ? 2 : 0.5);
  const [whole, setWhole] = useState(false);
  const [pane, setPane] = useState(0);
  const [treeOpen, setTreeOpen] = useState(false);
  const [choice, setChoice] = useState<string | null>(null); // what-if option on this step (GH-73)
  const preds = usePredictions(chapter);

  // Bound steps per block. Steps without the slider show the plain load (slider at 1).
  const bound = useMemo(() => outline.blocks.map((b, bi) => {
    const series = b.series?.() ?? {};
    const out: StepState[] = [];
    b.scene.steps.forEach((s, k) => out.push(bindStep(s, b.metrics(sliderOf(bi, s.control)), out[k - 1], series)));
    return out;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [outline, sliders]);

  const item = items[i];
  const block = item.scene ? outline.blocks[item.scene.block] : undefined;
  const written = item.scene ? bound[item.scene.block][item.scene.step] : undefined;
  const spec = item.scene && block ? block.scene.steps[item.scene.step] : undefined;
  // Predict (GH-74): undefined until answered or skipped; null when skipped.
  const given = written?.predict ? (item.key in preds.answers ? preds.answers[item.key] : preds.skipped.has(item.key) ? null : undefined) : undefined;
  const asking = !!written?.predict && given === undefined;
  // What the stage draws: masked before a prediction, else the step with its what-if option laid over.
  const step = written ? (asking ? maskStep(written) : applyWhatIf(written, choice)) : undefined;
  const prevStep = item.scene && item.scene.step > 0 ? bound[item.scene.block][item.scene.step - 1] : undefined;
  const section = sections[item.section];
  // Panes stack on a wide screen only while every pane keeps its blocks readable (fit.ts).
  const fits = useMemo(() => !!(step?.panes && block && panesFitStacked(step, block.scene.entities, block.scene.links)), [step, block]);
  const stacked = isWide && fits;
  // Tags too long for a one-line stage caption are shown as chips instead (labels.ts TAG_MAX).
  const [marks, setMarks] = useState<{ linkId: string; n: number; text: string }[]>([]);
  const notes = useMemo(
    () => {
      if (!step || !block || step.chart) return [];
      const views = step.panes?.length ? step.panes : [step];
      const tags = offStageTags(views, block.scene.entities);
      if (!isPhone) return tags;
      // Phone link markers: "1  Lucy → Alain: MARRIED".
      const name = (id: string) => block.scene.entities.find((e) => e.id === id)?.label ?? id;
      const marked = (step.panes?.length ? [] : marks).flatMap((m) => {
        const l = block.scene.links.find((x) => x.id === m.linkId);
        return l ? [{ id: `mark-${m.n}`, label: String(m.n), text: `${name(l.from)} → ${name(l.to)}: ${m.text}` }] : [];
      });
      return [...tags, ...offStageCounts(views, block.scene.entities), ...marked];
    },
    [step, block, isPhone, marks],
  );
  const inSection = items.map((x, k) => ({ x, k })).filter(({ x }) => x.section === item.section);

  const go = useCallback((n: number) => {
    setI(Math.max(0, Math.min(items.length - 1, n)));
    setWhole(false);
    setPane(0);
    setChoice(null);
  }, [items.length]);

  // Keep the step in the URL, so a step can be shared and a reload returns to it. Written once the
  // step settles: holding an arrow key changes step many times a second, and Safari throws after
  // 100 replaceState calls in 10 s, which took the whole page down (owner report, 11 Dec 2026).
  useEffect(() => {
    const t = window.setTimeout(() => {
      const url = new URL(window.location.href);
      url.searchParams.set("step", item.key);
      url.searchParams.delete("scene");
      try { window.history.replaceState(null, "", url); } catch { /* the browser refused: the URL just lags */ }
    }, URL_SETTLE_MS);
    return () => window.clearTimeout(t);
  }, [item.key]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof Element ? e.target : document.body; // events fired on window have no element
      if (t.closest("input, textarea, [role=slider], [role=tablist], [role=radiogroup]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowRight") { go(i + 1); e.preventDefault(); }
      else if (e.key === "ArrowLeft") { go(i - 1); e.preventDefault(); }
      else if (e.key === "r" || e.key === "R") setReplay((n) => n + 1);
      else if (e.key === " " && !t.closest("button, a")) { setPaused((p) => !p); e.preventDefault(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, i]);

  const maxPackets = isPhone ? MAX_PACKETS_PHONE : MAX_PACKETS;
  const next = items[i + 1];
  const nextLabel = next ? (next.section !== item.section ? sections[next.section].title : next.name) : null;

  let stage: React.ReactNode;
  if (block && step?.chart) {
    stage = <ChartView chart={step.chart} reduced={reduced} label={`${block.title}, ${step.title}`} key={`${block.scene.id}-${step.id}`} />;
  } else if (block && step && item.scene) {
    const common = { entities: block.scene.entities, links: block.scene.links, reduced, paused: paused || asking, replay, speed, maxPackets, chips: step.chips };
    const focus = isPhone && !whole ? phoneFocusOf(step, block.scene.entities) : step.camera.focus;
    const panes = step.panes;
    const onTabKey = (e: React.KeyboardEvent) => {
      if (!panes || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
      const n = (pane + (e.key === "ArrowRight" ? 1 : panes.length - 1)) % panes.length;
      setPane(n);
      (e.currentTarget.children[n] as HTMLElement | undefined)?.focus();
      e.preventDefault();
      e.stopPropagation();
    };
    stage = panes ? (
      <div className="scn-panes" data-split={stacked || undefined}>
        {!stacked && (
          <div className="scn-tabs" role="tablist" aria-label="Design" onKeyDown={onTabKey}>
            {panes.map((p, k) => (
              <button key={p.label} type="button" role="tab" id={`pane-tab-${k}`} aria-selected={pane === k} aria-controls={`pane-${k}`} tabIndex={pane === k ? 0 : -1} className="scn-tab" onClick={() => setPane(k)}>
                {p.label}
              </button>
            ))}
          </div>
        )}
        {panes.map((p, k) => (stacked || pane === k) && (
          <figure key={p.label} className="scn-pane" {...(stacked ? {} : { id: `pane-${k}`, role: "tabpanel", "aria-labelledby": `pane-tab-${k}` })}>
            {stacked && <figcaption className="scn-pane-label">{p.label}</figcaption>}
            <Scene {...common} maxPackets={Math.floor(maxPackets / 2)} view={isPhone ? { ...p, countsOff: true } : p} focus={(isPhone && p.phoneFocus) || p.show} label={`${block.title}: ${p.label}`} />
          </figure>
        ))}
      </div>
    ) : (
      <>
        <Scene {...common} onMarks={setMarks} view={isPhone ? (whole ? { ...step, countsOff: true } : phoneView(step, block.scene.entities)) : step} focus={focus} previousShow={choice && written ? written.show : prevStep?.show} label={`${block.title}, ${step.title}`} />
        {isPhone && step.camera.phoneFocus && (
          <button type="button" className="scn-whole" aria-pressed={whole} onClick={() => setWhole((w) => !w)}>{whole ? "Focus" : "Whole system"}</button>
        )}
      </>
    );
  } else {
    stage = (
      <div className="scn-pending">
        <p className="scn-pending-label">Scene in progress</p>
        <p className="scn-pending-text">{item.lesson.scene.replace(/\*\*/g, "")}</p>
      </div>
    );
  }

  const control = step?.control;
  // The stage caption: the step's own, else its block's. "Packets illustrate" is dropped on a step
  // with no packets, and the line shows only where it differs from the scene's previous step's.
  const noteAt = (k: number): string | undefined => {
    const it = items[k];
    if (!it?.scene) return undefined;
    const b = outline.blocks[it.scene.block], sp = b.scene.steps[it.scene.step], st = bound[it.scene.block][it.scene.step];
    const text = sp.note ?? b.sourceNote ?? (b.source === "book" ? "Packets illustrate; numbers are the book's facts." : "Packets illustrate; numbers come from the simulator.");
    const moving = st.flows.length > 0 || !!st.panes?.some((p) => p.flows.length > 0) || !!st.whatIf?.options.some((o) => o.flows.length > 0);
    return moving ? text : stripPackets(text);
  };
  const prevSame = (() => { for (let k = i - 1; k >= 0; k--) if (items[k].scene?.block === item.scene?.block) return k; return -1; })();
  const note = item.scene && (prevSame < 0 || noteAt(prevSame) !== noteAt(i)) ? noteAt(i) : undefined;
  const dimmed = !!(written?.whatIf && !asking && written.whatIf.options.some((o) => o.id === choice)); // the text describes the base
  const whatIf = written?.whatIf && !asking ? <WhatIfControl whatIf={written.whatIf} choice={choice} onChoose={setChoice} /> : null;
  const bi = item.scene?.block ?? 0;

  return (
    <MotionConfig reducedMotion="user">
      <div className="scn-shell">
        <aside className="scn-tree" data-open={treeOpen || undefined} aria-label="Chapter">
          <nav ref={treeMore} className="scn-tree-inner">
            <p className="scn-tree-title">{title}</p>
            {sections.map((sec, si) => {
              const own = items.map((x, k) => ({ x, k })).filter(({ x }) => x.section === si);
              const open = si === item.section;
              return (
                <div key={sec.n} className="scn-tree-group">
                  <button type="button" className="scn-tree-section" aria-expanded={open} onClick={() => { go(own[0].k); }}>
                    <span className="num">{sec.n}</span>{sec.title}
                  </button>
                  {/* Featured book examples stay findable when their section is closed. */}
                  {!open && outline.blocks.map((b, bk) => b.featured && items.find((x) => x.scene?.block === bk)?.section === si && (
                    <button key={b.scene.id} type="button" className="scn-tree-feature" onClick={() => { go(own.find(({ x }) => x.scene?.block === bk)!.k); setTreeOpen(false); }}>
                      Book example: {b.title}
                    </button>
                  ))}
                  {open && (
                    <ol className="scn-tree-steps">
                      {own.map(({ x, k }, n) => {
                        // A block's title shows once per section, at its first step there.
                        const startsBlock = x.scene && own.findIndex((o) => o.x.scene?.block === x.scene!.block) === n;
                        const b = x.scene ? outline.blocks[x.scene.block] : undefined;
                        return (
                          <li key={x.key}>
                            {startsBlock && b && <p className="scn-tree-block" data-featured={b.featured || undefined}>{b.featured && <span className="scn-tree-badge">Book example</span>}{b.title}</p>}
                            <button type="button" aria-current={k === i ? "step" : undefined} data-done={k < i || undefined} data-scene={x.scene ? true : undefined} onClick={() => { go(k); setTreeOpen(false); }}>
                              <span className="num">{n + 1}</span>{x.name}
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>
              );
            })}
          </nav>
        </aside>
        {treeOpen && <button type="button" className="scn-scrim" aria-label="Close chapter" onClick={() => setTreeOpen(false)} />}

        <section className="scn-main" aria-label="Diagram">
          <div className="scn-head">
            <button type="button" className="scn-tree-toggle" aria-expanded={treeOpen} onClick={() => setTreeOpen((o) => !o)}>Chapter</button>
            <h1 className="scn-title">{block ? block.title : section.title}</h1>
          </div>
          {step && (step.chips.length > 0 || notes.length > 0) && (
            <ul className="scn-chips" aria-label="Numbers for this step">
              {step.chips.map((c, k) => <ChipView key={`${step.id}-${c.id}-${asking ? "ask" : "show"}`} chip={c} reduced={reduced} lead={k === 0} masked={asking} revealed={!!written?.predict && !asking} />)}
              {notes.map((n) => (
                <li key={`${step.id}-note-${n.id}-${n.text}`} className="scn-chip" data-note>
                  <span className="scn-chip-label">{n.label}</span>
                  <span className="scn-chip-value">{n.text}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="scn-stagebox">{stage}</div>
          {/* Phones keep the stage sticky over the page, so there the control sits in the panel, by the slider. */}
          {!isPhone && whatIf}
          {block && item.scene && <TimeBars spec={block.scene.steps[item.scene.step].timeline} metrics={block.metrics(sliderOf(item.scene.block, block.scene.steps[item.scene.step].control))} />}
          {block && step?.chart && note && <p className="scn-legend-note">{note}</p>}
          {block && !step?.chart && (
            <div className="scn-controls">
              <ul className="scn-legend" aria-label="Legend">
                {(step ? legendOps(step, block.scene.legend) : []).map((op) => <li key={op}><LegendMark op={op} />{(item.scene && block.scene.steps[item.scene.step].opLabels?.[op]) || OP_LABEL[op]}</li>)}
                {/* Where the numbers come from: said when it changes within a scene (owner: no repeats). */}
                {note && <li className="scn-legend-note">{note}</li>}
              </ul>
              <div className="scn-buttons">
                <button
                  type="button"
                  className="scn-btn num"
                  onClick={cycleSpeed}
                  disabled={reduced}
                  aria-label={`Animation speed ${speed}×`}
                >
                  {speed}×
                </button>
                <button type="button" className="scn-btn" onClick={() => setReplay((n) => n + 1)} disabled={reduced} aria-keyshortcuts="R">Replay</button>
                <button type="button" className="scn-btn" onClick={() => setPaused((p) => !p)} aria-pressed={paused} disabled={reduced} aria-keyshortcuts="Space">{paused ? "Play" : "Pause"}</button>
              </div>
            </div>
          )}
          <ol className="scn-stepper" aria-label={`Steps in ${section.title}`} data-dense={stepperDense(inSection.map(({ x }) => x.name)) || undefined}>
            {inSection.map(({ x, k }, n) => (
              <li key={x.key}>
                <button type="button" aria-current={k === i ? "step" : undefined} data-done={k < i || undefined} onClick={() => go(k)} title={x.name}>
                  <span className="scn-stepper-n num">{n + 1}</span>
                  <span className="scn-stepper-name">{x.name}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>

        <aside className="scn-panel" aria-live="polite" aria-label="Step">
          <div ref={panelMore} className="scn-panel-body">
            <p className="scn-step-meta">
              <span className="scn-step-count"><span className="scn-step-section">{section.title}</span> <span className="scn-step-of">· step <Counter value={inSection.findIndex(({ k }) => k === i) + 1} fontSize={13} fontWeight={500} textColor="var(--muted)" tabular intro={false} motionBlur={false} duration={reduced ? 0 : 0.35} bounce={0} /> of <span className="num">{inSection.length}</span></span></span>
              {step && <span className="scn-tag-pill" data-tag={step.tag}>{TAG_LABEL[step.tag]}</span>}
            </p>
            <h2 className="scn-step-title">{step ? step.title : item.lesson.title}</h2>
            {/* Once per lesson step, like the book passage: never the same chip on consecutive steps. */}
            {!(i > 0 && items[i - 1].lesson.id === item.lesson.id) && <PracticeChip stepId={item.lesson.id} sections={sections} terms={terms} scenarios={scenarios} tries={tries[item.lesson.id]} before={i > 0 ? { stepId: items[i - 1].lesson.id, tries: tries[items[i - 1].lesson.id] } : undefined} />}
            {step?.card && <div className="scn-card"><span className="scn-card-label">{step.card.label}</span><p>{step.card.text}</p></div>}
            {written?.whatIf && !asking && <WhatIfShowing whatIf={written.whatIf} choice={choice} />}
            {written?.predict && (
              <PredictPanel
                key={item.key}
                predict={written.predict}
                given={given}
                numbers={/\{[\w.]+(\|\w+)?\}/.test(spec?.predict?.why ?? "")}
                onAnswer={(id) => preds.answer(item.key, id)}
                onSkip={() => preds.skip(item.key)}
                onAgain={() => preds.again(item.key)}
              />
            )}
            {!asking && (step ? step.body : sentences(item.lesson.text)).map((p, k) => <p key={k} className="scn-step-text" data-dimmed={dimmed || undefined}><Rich text={p} terms={terms} /></p>)}
            {isPhone && whatIf}
            {control && (
              <div className="scn-control">
                <span className="scn-control-label">{control.label}: <span className="num">{format(sliderOf(bi, control), "int")}</span></span>
                <ElasticSlider
                  startingValue={0}
                  maxValue={1000}
                  isStepped
                  stepSize={1}
                  value={Math.round(sliderPosition(control, sliderOf(bi, control)) * 1000)}
                  onChange={(v) => setSliders((s) => ({ ...s, [`${bi}:${control.id}`]: sliderValue(control, v / 1000) }))}
                  valuePosition="none"
                  ariaLabel={control.label}
                  formatValue={(v) => `${format(sliderValue(control, v / 1000), "int")} ${control.unit ?? ""}`.trim()}
                  rangeColor="var(--ink)"
                  thumb
                  style={{ width: "100%" }}
                />
                <span className="scn-control-scale num" aria-hidden>
                  {[0, 0.5, 1].map((t) => <span key={t}>{compact.format(sliderValue(control, t))}</span>)}
                </span>
              </div>
            )}
            {!asking && <div className="scn-callout" data-kind={step ? step.callout.kind : "key"} data-dimmed={dimmed || undefined}>
              <span className="scn-callout-label">{CALLOUT_LABEL[step ? step.callout.kind : "key"]}</span>
              <p><Rich text={step ? step.callout.text : item.lesson.key} terms={terms} /></p>
            </div>}
            {/* What changed sits above the book passage, so it stays in view above Next. */}
            {step && !asking && step.changed.length > 0 && (
              <div className="scn-changed" data-dimmed={dimmed || undefined}>
                <span className="scn-changed-label">What changed</span>
                <ul>
                  {step.changed.map((c, k) => <li key={k} data-sign={c.sign}><span className="num" aria-hidden>{c.sign}</span><span className="sr-only">{c.sign === "+" ? "Added: " : c.sign === "−" ? "Removed: " : "Changed: "}</span>{c.text}</li>)}
                </ul>
              </div>
            )}
            {/* A lesson step's book passage shows in full on its first stage step only (owner, 11 Dec 2026). */}
            {i > 0 && items[i - 1].lesson.id === item.lesson.id ? (
              // Shown once: the steps after it only say where in the book they come from.
              <p className="scn-book scn-book-again" key={`book-${item.key}`}>
                <span className="scn-book-ref">{item.lesson.ref.replace(/\.$/, "")}</span>
              </p>
            ) : (
              <div className="scn-book">
                <span className="scn-book-label">From the book</span>
                {/* The book's example often states the answer, so it waits for the prediction. */}
                {asking ? <p className="scn-book-wait">Shown after you answer.</p> : <p><Rich text={item.lesson.book} terms={terms} /></p>}
                <p className="scn-book-ref">{item.lesson.ref.replace(/\.$/, "")}</p>
              </div>
            )}
            {!next && scenarios.length > 0 && (
              <div className="scn-practice">
                <h3 className="scn-practice-title">Practise this chapter</h3>
                <EndCards scenarios={scenarios} />
              </div>
            )}
            <p className="scn-keys">← → step · R replay · Space pause</p>
          </div>
          <div className="scn-foot">
            <button type="button" className="scn-back" onClick={() => go(i - 1)} disabled={i === 0}><Arrow dir="left" />Back</button>
            {nextLabel ? (
              <button type="button" className="scn-next" onClick={() => go(i + 1)}>Next: {nextLabel}<Arrow dir="right" /></button>
            ) : (
              <span className="scn-next" aria-disabled>End of the chapter</span>
            )}
          </div>
        </aside>

        <nav className="scn-bottombar" aria-label="Step navigation">
          <button type="button" className="scn-back" onClick={() => go(i - 1)} disabled={i === 0} aria-label="Back"><Arrow dir="left" /><span>Back</span></button>
          <div className="scn-dots">
            {inSection.length <= 8 ? (
              <span className="scn-dots-row" aria-hidden>{inSection.map(({ x, k }) => <span key={x.key} data-on={k === i || undefined} data-done={k < i || undefined} />)}</span>
            ) : (
              // Long sections: a progress bar, since a dot per step would not fit a phone.
              <span className="scn-dots-bar" aria-hidden><span style={{ transform: `scaleX(${(inSection.findIndex(({ k }) => k === i) + 1) / inSection.length})` }} /></span>
            )}
            <span className="scn-dots-name"><span className="num">{inSection.findIndex(({ k }) => k === i) + 1}/{inSection.length}</span> {item.name}</span>
          </div>
          {next ? (
            <button type="button" className="scn-next" onClick={() => go(i + 1)} aria-label={`Next: ${nextLabel}`}><span>Next</span><Arrow dir="right" /></button>
          ) : (
            <button type="button" className="scn-next" disabled>End of the chapter</button>
          )}
        </nav>
      </div>
    </MotionConfig>
  );
}
