"use client";
// "Run for real" (GH-92): the learner's board replayed with real cache and queue code and the rest counted, from the run bar. The
// replay plays on their own nodes and edges; over it one verdict, and under it only the boxes worth a look. A learning view: nothing here changes the board or the grade.
import { useEffect, useMemo, useRef, useState } from "react";
import "@/src/scene/scene.css";
import type { DesignGraph, Probe, TestCase } from "@/src/contracts";
import type { CacheTraffic } from "@/src/labs/measured";
import { designFrame, stageFor } from "@/src/labs/design/replay";
import { faultChoices, faultFromProbe, type DesignFault, type DesignRun } from "@/src/labs/design/run";
import { opName, storyOf, type Row, type Story } from "@/src/labs/design/story";
import { useMedia } from "@/src/home/useMedia";
import { Scene } from "@/src/scene/Scene";
import { Bill, budgetOf } from "@/src/scenario/Bill";
import { ms } from "@/src/scenario/runs";
import { useReducedMotion } from "@/src/scenario/useReducedMotion";
import { HowRunWorksButton, RealEngines } from "@/src/scenario/explain/HowRunWorks";
import { Segmented } from "../workspace/Segmented";
import { useDesignRun } from "./DesignRunState";
import { LeftOutNote, type LeftOutItem } from "./DesignRunLeftOut";

export const REPLAY_TITLE = "Replay your design: real cache and queue code, the rest counted";
const PLAY_MS = 8000;
const BTN = "min-h-11 rounded-lg border border-grid-major bg-paper px-3 text-sm font-medium transition-colors duration-150 hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none";
const LEVEL = { ok: "text-ink", warn: "text-[#9a3412]", bad: "text-bad" } as const;

type Probes = readonly Pick<Probe, "id" | "label" | "failures" | "burst">[];

// The faults on offer: the scenario's own Break it probes where they fit this board, else a kill, a
// spike and a slow database picked from it.
export function faultsFor(graph: DesignGraph, probes: Probes | undefined, labelOf: (id: string) => string) {
  const fromProbes = (probes ?? []).flatMap((p) => {
    const fault = faultFromProbe(graph, p);
    return fault ? [{ id: p.id, label: p.label, fault }] : [];
  });
  return fromProbes.length ? fromProbes : faultChoices(graph, labelOf);
}

export const canRunForReal = (graph: DesignGraph) => graph.nodes.some((n) => n.type === "client") && graph.edges.length > 0;

// The button beside Run, and the dialog it opens.
export function DesignRunButton({ graph, testCases, traffic, probes, seed = 1, labelOf, disabled, leftOut, onShowElement }: {
  graph: DesignGraph;
  leftOut?: readonly LeftOutItem[]; // drawn things the converter left out of the graph
  onShowElement?: (elementId: string) => void;
  probes?: Probes;
  testCases: readonly TestCase[];
  traffic?: CacheTraffic;
  seed?: number;
  labelOf?: (id: string) => string;
  disabled?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const ready = canRunForReal(graph) && testCases.length > 0;
  useEffect(() => {
    if (open) dialog.current?.showModal?.();
    else dialog.current?.close?.();
  }, [open]);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled || !ready}
        title={ready ? REPLAY_TITLE : "Draw a client and connect it first"}
        className="min-h-11 shrink-0 rounded-lg border border-accent px-3 max-sm:px-1.5 text-sm font-semibold text-accent transition-colors duration-150 hover:bg-accent hover:text-paper disabled:border-grid-major disabled:text-faint disabled:hover:bg-transparent motion-reduce:transition-none"
      >
        Run for real
      </button>
      <HowRunWorksButton />
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-label={REPLAY_TITLE}
        className="m-auto w-[min(72rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-1.5rem)] overflow-y-auto overflow-x-hidden overscroll-contain rounded-[12px] bg-transparent p-0 backdrop:bg-ink/40 transition-[opacity,translate] duration-200 ease-[var(--ease-out)] starting:open:translate-y-3 starting:open:opacity-0 motion-reduce:transition-none"
      >
        {open && <DesignRunPanel graph={graph} testCases={testCases} traffic={traffic} probes={probes} leftOut={leftOut} onShowElement={onShowElement ? (id) => { setOpen(false); onShowElement(id); } : undefined} seed={seed} labelOf={labelOf} onClose={() => setOpen(false)} />}
      </dialog>
    </>
  );
}

export function DesignRunPanel({ graph, testCases, traffic, probes, seed = 1, labelOf = (id) => id, onClose, leftOut = [], onShowElement, size }: {
  graph: DesignGraph;
  size?: { requests: number; simMaxRequests: number }; // tests: a smaller run
  leftOut?: readonly LeftOutItem[];
  onShowElement?: (elementId: string) => void;
  probes?: Probes;
  testCases: readonly TestCase[];
  traffic?: CacheTraffic;
  seed?: number;
  labelOf?: (id: string) => string;
  onClose?: () => void;
}) {
  // The board as it was when the dialog opened: later edits behind the dialog must not restart the
  // run (each restart drops the reply it was waiting for).
  const [snap] = useState(graph);
  const choices = useMemo(() => faultsFor(snap, probes, labelOf), [snap, probes, labelOf]);
  const [caseId, setCaseId] = useState(testCases[0]?.id ?? "");
  const [faultId, setFaultId] = useState<string>("none");
  const { state, run, start, retry } = useDesignRun();
  const latest = useRef({ choices, testCases, traffic, size });
  // Before the effect that starts a run, so it reads this render's values.
  useEffect(() => {
    latest.current = { choices, testCases, traffic, size };
  });

  useEffect(() => {
    const { choices, testCases, traffic } = latest.current;
    const testCase = testCases.find((t) => t.id === caseId) ?? testCases[0];
    const fault: DesignFault | undefined = choices.find((c) => c.id === faultId)?.fault;
    if (testCase) start(snap, testCase, seed, { traffic, fault, ...latest.current.size });
  }, [snap, caseId, faultId, seed, start]);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 bg-paper p-4 sm:p-6" data-design-run>
      <header className="flex items-start justify-between gap-4">
        <h2 className="t-title">{REPLAY_TITLE}</h2>
        {onClose && <button type="button" onClick={onClose} className={`${BTN} shrink-0`}>Close</button>}
      </header>
      <LeftOutNote items={leftOut} onShow={onShowElement} />
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        {testCases.length > 1 && (
          <Segmented label="Load" options={testCases.map((t) => ({ value: t.id, label: t.label }))} value={caseId} onChange={setCaseId} size="sm" describe={false} wrap />
        )}
        <Segmented
          label="Add a fault of your own"
          options={[{ value: "none", label: "No extra fault" }, ...choices.map((c) => ({ value: c.id, label: c.label }))]}
          value={faultId}
          onChange={setFaultId}
          size="sm"
          describe={false}
          wrap
        />
      </div>
      {state.status === "error" ? (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className="t-ui text-bad">{state.message}</p>
          <button type="button" onClick={retry} className={BTN}>Try again</button>
        </div>
      ) : !run ? (
        <Progress share={state.status === "running" ? state.progress : 0} />
      ) : (
        <div className={`grid grid-cols-[minmax(0,1fr)] gap-5 transition-opacity duration-200 motion-reduce:transition-none ${state.status === "running" ? "opacity-60" : ""}`} aria-busy={state.status === "running"}>
          <Result graph={snap} run={run} testCase={testCases.find((t) => t.id === caseId) ?? testCases[0]} labelOf={labelOf} />
        </div>
      )}
      <details data-where>
        <summary className="t-label min-h-11 cursor-pointer content-center text-accent">What runs, and where</summary>
        <div className="pb-2 pt-1"><RealEngines /></div>
      </details>
    </div>
  );
}

function Result({ graph, run, testCase, labelOf }: { graph: DesignGraph; run: DesignRun; testCase: TestCase; labelOf: (id: string) => string }) {
  const story = useMemo(() => storyOf(run, graph, labelOf), [run, graph, labelOf]);
  return (
    <>
      <div role="status" data-verdict={story.tone}>
        <p className={`t-title ${LEVEL[story.tone]}`}>{story.head}</p>
        <p className="t-body mt-1 max-w-[75ch]">{story.text}</p>
        {story.idle.length > 0 && <p className="t-ui mt-1 text-muted">No traffic reaches: {story.idle.join(", ")}.</p>}
      </div>
      {/* A new run plays from the start. */}
      <DesignReplay key={runKey(run)} graph={graph} run={run} story={story} labelOf={labelOf} />
      <Findings story={story} />
      <Latency run={run} />
      {/* The test's own load: a fault added here changes what breaks, not what is paid. */}
      {budgetOf(testCase) !== undefined && <Bill graph={graph} cases={[testCase]} labelOf={labelOf} />}
      <ul className="t-caption grid max-w-[75ch] gap-1 text-muted">
        {run.notes.map((n) => <li key={n}>{named(n, graph, labelOf)}</li>)}
        <li>This looks at load only. The checks on your board also judge waiting time and cost, and your grade comes from them.</li>
      </ul>
    </>
  );
}
const keys = new WeakMap<DesignRun, number>();
let made = 0;
const runKey = (run: DesignRun) => {
  if (!keys.has(run)) keys.set(run, ++made);
  return keys.get(run)!;
};

// The engine's notes name boxes by the board's ids; people know them by their names.
const named = (text: string, graph: DesignGraph, labelOf: (id: string) => string) =>
  graph.nodes.reduce((t, n) => t.split(`${n.label ?? n.id}:`).join(`${labelOf(n.id)}:`), text);
// A thin bar while the walk runs: the first run of a panel has nothing else to show.
function Progress({ share }: { share: number }) {
  const n = Math.round(share * 100);
  return (
    <div role="status" className="grid max-w-md gap-2">
      <p className="t-ui text-muted">Running {(100_000).toLocaleString("en-GB")} requests through your design…</p>
      <div role="progressbar" aria-label="Run progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={n} className="h-1.5 overflow-hidden rounded-full bg-grid-major">
        <div className="h-full origin-left bg-accent transition-transform duration-150 ease-out motion-reduce:transition-none" style={{ transform: `scaleX(${share})` }} />
      </div>
    </div>
  );
}

export function DesignReplay({ graph, run, story, labelOf }: { graph: DesignGraph; run: DesignRun; story: Story; labelOf: (id: string) => string }) {
  const reduced = useReducedMotion();
  const tall = useMedia("(max-width: 639px)");
  const { event } = story;
  // With motion off, it rests where there is most to see: just before the event ends, else at the end.
  const rest = event ? Math.max(event.from, event.to - 0.01) / run.durationS : 1;
  const [t, setT] = useState(reduced ? rest : 0);
  const [playing, setPlaying] = useState(!reduced);
  // Reduced motion turned on mid-play goes to the resting frame; pressing Play after that still plays.
  const [wasReduced, setWasReduced] = useState(reduced);
  if (reduced !== wasReduced) {
    setWasReduced(reduced);
    if (reduced) {
      setT(rest);
      setPlaying(false);
    }
  }
  const raf = useRef(0);
  const scene = useMemo(() => stageFor(graph, run, story, labelOf, tall), [graph, run, story, labelOf, tall]);
  const view = useMemo(() => designFrame(scene.graph, run, t), [scene, run, t]);
  const left = graph.nodes.length - scene.graph.nodes.length;

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      setT((x) => {
        const next = Math.min(1, x + dt / PLAY_MS);
        if (next >= 1) setPlaying(false);
        return next;
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing]);

  const at = t * run.durationS;
  const stage = !event ? "Steady load" : at < event.from ? "Before" : at < event.to ? event.title.replace(/\.$/, "") : "After";
  const share = (s: number) => `${(Math.min(1, s / run.durationS) * 100).toFixed(2)}%`;
  return (
    <figure className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2" data-design-replay>
      <div className="relative overflow-hidden border border-grid-major bg-white" style={{ height: scene.height }}>
        <Scene entities={scene.entities} links={scene.links} view={view} placeFor={scene.placeFor} focus={scene.placeFor.show} reduced={reduced} paused={!playing && t < 1} replay={0} maxPackets={32} label={`Your design replayed, ${stage.toLowerCase()}`} />
      </div>
      <figcaption className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
        <button type="button" className={`${BTN} min-w-20`} onClick={() => { if (t >= 1) setT(0); setPlaying((p) => !p || t >= 1); }}>{playing ? "Pause" : t >= 1 ? "Replay" : "Play"}</button>
        <span className={`t-ui ${stage === "Before" || stage === "After" || !event ? "text-muted" : "font-medium text-ink"}`} data-stage>{stage}</span>
        <span className="t-caption num text-end">{Math.round(at)} s of {run.durationS} s</span>
        <span className="relative col-span-3 block">
          {/* The event's span, over the track it is scrubbed on. */}
          {event && <span aria-hidden data-event className="absolute top-0 h-1 rounded-full bg-[#c2410c]" style={{ left: share(event.from), width: `calc(${share(event.to)} - ${share(event.from)})` }} />}
          <input type="range" min={0} max={100} value={Math.round(t * 100)} onChange={(e) => { setPlaying(false); setT(Number(e.target.value) / 100); }} aria-label="Replay position" aria-valuetext={`${Math.round(at)} seconds, ${stage}`} className="block min-h-8 w-full accent-accent pointer-coarse:min-h-11" />
        </span>
        {left > 0 && <span className="t-caption col-span-3">Drawn here: the boxes worth a look and how requests reach them. The other {left} are in the list below.</span>}
      </figcaption>
    </figure>
  );
}

// The boxes worth a look, then the rest folded away.
export function Findings({ story }: { story: Story }) {
  const notable = story.rows.filter((r) => r.notable);
  const others = story.rows.filter((r) => !r.notable);
  if (!story.rows.length) return null;
  return (
    <section aria-label={story.event ? "Before, during and after" : "Model against replay"} className="grid gap-2">
      {notable.length > 0 && <Table columns={story.columns} rows={notable} />}
      {others.length > 0 && (
        <details>
          <summary className="t-ui min-h-11 cursor-pointer content-center text-accent">{notable.length ? `${others.length} ${others.length > 1 ? "others" : "other"} as expected` : `All ${others.length} boxes as expected`}</summary>
          <Table columns={story.columns} rows={others} />
        </details>
      )}
    </section>
  );
}

function Table({ columns, rows }: { columns: string[]; rows: Row[] }) {
  const heads = ["Component", ...columns, "In plain words"];
  return (
    // A table on wide screens; on phones each row stacks and every value names its column. Display
    // changes drop the table's own semantics in some browsers, so the roles are stated.
    <table role="table" className="block w-full border-collapse text-sm sm:table">
      <thead role="rowgroup" className="sr-only sm:not-sr-only sm:table-header-group">
        <tr role="row" className="border-b border-ink/20 text-start text-muted">
          {heads.map((c) => <th key={c} role="columnheader" scope="col" className="py-2 pe-4 text-start font-medium last:pe-0">{c}</th>)}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block sm:table-row-group">
        {rows.map((r) => (
          <tr key={r.id} role="row" className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-x-3 border-b border-grid-major py-2.5 align-top sm:table-row sm:py-0">
            <th role="rowheader" scope="row" className="col-span-full block pb-1 text-start font-semibold sm:table-cell sm:py-2.5 sm:pe-4 sm:font-medium">{r.label}</th>
            {r.cells.map((c, i) => (
              <td key={columns[i]} role="cell" className={`num block py-0.5 sm:table-cell sm:whitespace-nowrap sm:py-2.5 sm:pe-4 ${c.tone === "ok" ? "text-ink" : `font-medium ${LEVEL[c.tone]}`}`}>
                <span aria-hidden="true" className="t-caption block font-sans font-normal sm:hidden">{columns[i]}</span>
                {c.text}
              </td>
            ))}
            <td role="cell" className="col-span-full block py-0.5 sm:table-cell sm:py-2.5">
              {r.line}
              {r.knob && <span className="mt-0.5 block text-muted">{r.knob}</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// What a cache short of the model's hit rate does to waiting, by the model.
function Latency({ run }: { run: DesignRun }) {
  const ops = Object.keys(run.model.ops).filter((op) => Math.round(run.measured.ops[op]?.p99Ms ?? 0) !== Math.round(run.model.ops[op].p99Ms));
  if (!ops.length || !run.nodes.some((n) => n.cache && n.cache.basis !== "rate" && Math.abs(n.cache.hitRate - n.cache.modelHitRate) >= 0.05)) return null;
  return (
    <p className="t-ui max-w-[75ch]">
      With the hit rates measured here, the slowest 1 in 100 would take at least{" "}
      {ops.map((op, i) => (
        <span key={op}>
          {i > 0 && (i === ops.length - 1 ? " and " : ", ")}
          <span className="num font-semibold">{ms(run.measured.ops[op]?.p99Ms ?? 0)}</span> for {opName(op)} (with the model&apos;s: <span className="num">{ms(run.model.ops[op].p99Ms)}</span>)
        </span>
      ))}
      , by the simulator.
    </p>
  );
}
