"use client";
// "Run for real" (GH-92): the learner's board replayed with real cache and queue code and the rest counted, from the run bar. The
// replay plays on their own nodes and edges; under it, what the model assumed beside what the engines
// measured, node by node. A learning view: nothing here changes the board or the grade.
import { useEffect, useMemo, useRef, useState } from "react";
import "@/src/scene/scene.css";
import type { DesignGraph, Probe, TestCase } from "@/src/contracts";
import type { CacheTraffic } from "@/src/labs/measured";
import { designFrame } from "@/src/labs/design/replay";
import { FAULT_AT, faultChoices, faultFromProbe, findings, QUEUE_SECONDS, type DesignFault, type DesignRun } from "@/src/labs/design/run";
import { Scene } from "@/src/scene/Scene";
import { ms } from "@/src/scenario/runs";
import { layout } from "@/src/scenario/breakScene";
import { useReducedMotion } from "@/src/scenario/useReducedMotion";
import { HowRunWorksButton, RealEngines } from "@/src/scenario/explain/HowRunWorks";
import { Segmented } from "../workspace/Segmented";
import { useDesignRun } from "./DesignRunState";
import { LeftOutNote, type LeftOutItem } from "./DesignRunLeftOut";

export const REPLAY_TITLE = "Replay your design: real cache and queue code, the rest counted";
const PLAY_MS = 6000;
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
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 bg-paper p-5 sm:p-6" data-design-run>
      <header className="flex items-start justify-between gap-4">
        <div className="grid gap-1">
          <h2 className="t-title">{REPLAY_TITLE}</h2>
          <p className="t-ui text-muted">
            Caches really evict keys, queues keep a real log, and rate limiters turn requests away. Every other box only counts what reaches it. The simulator still gives the latency. Your grade doesn&apos;t change.
          </p>
        </div>
        {onClose && <button type="button" onClick={onClose} className={`${BTN} shrink-0`}>Close</button>}
      </header>
      <details className="group" data-where>
        <summary className="t-label min-h-11 cursor-pointer content-center text-accent">What runs, and where</summary>
        <div className="pb-2 pt-1"><RealEngines /></div>
      </details>
      <LeftOutNote items={leftOut} onShow={onShowElement} />
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        {testCases.length > 1 && (
          <Segmented label="Load" options={testCases.map((t) => ({ value: t.id, label: t.label }))} value={caseId} onChange={setCaseId} size="sm" describe={false} wrap />
        )}
        <Segmented
          label="Fault during the run"
          options={[{ value: "none", label: "No fault" }, ...choices.map((c) => ({ value: c.id, label: c.label }))]}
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
          <DesignReplay key={`${caseId}:${faultId}`} graph={snap} run={run} labelOf={labelOf} />
          <Findings run={run} labelOf={labelOf} />
          <Latency run={run} />
          {run.notes.length > 0 && (
            <ul className="t-caption grid gap-1 text-muted">
              {run.notes.map((n) => <li key={n}>{named(n, snap, labelOf)}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// The engine's notes name boxes by the board's ids; people know them by their names.
const named = (text: string, graph: DesignGraph, labelOf: (id: string) => string) =>
  graph.nodes.reduce((t, n) => t.split(`${n.label ?? n.id}:`).join(`${labelOf(n.id)}:`), text);
// "save_position" reads as "Save position"; a long wait reads in seconds.
const opName = (op: string) => op.charAt(0).toUpperCase() + op.slice(1).replace(/_/g, " ");
const inWords = (text: string) => text.replace(/\b(\d{4,}) ms\b/g, (_, v) => ms(Number(v)));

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

const faultLabel = (f: DesignFault, labelOf: (id: string) => string) =>
  f.kind === "spike" ? `${f.multiplier ?? 10}× traffic` : f.kind === "slow" ? `${labelOf(f.nodeId)} slowed ${f.factor ?? 10}×` : f.instances ? `one instance of ${labelOf(f.nodeId)} killed` : `${labelOf(f.nodeId)} killed`;

export function DesignReplay({ graph, run, labelOf }: { graph: DesignGraph; run: DesignRun; labelOf: (id: string) => string }) {
  const reduced = useReducedMotion();
  const [t, setT] = useState(reduced ? 1 : 0);
  const [playing, setPlaying] = useState(!reduced);
  // Reduced motion turned on mid-play goes to the end; pressing Play after that still plays.
  const [wasReduced, setWasReduced] = useState(reduced);
  if (reduced !== wasReduced) {
    setWasReduced(reduced);
    if (reduced) {
      setT(1);
      setPlaying(false);
    }
  }
  const raf = useRef(0);
  const { entities, links } = useMemo(() => layout(graph, labelOf), [graph, labelOf]);
  const view = useMemo(() => designFrame(graph, run, t), [graph, run, t]);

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

  const queued = run.nodes.find((n) => n.queue);
  const phase = run.fault ? (t < FAULT_AT ? "Before the fault" : `After: ${faultLabel(run.fault, labelOf)}`) : queued ? `${Math.round(t * QUEUE_SECONDS)} s of ${QUEUE_SECONDS} s` : "Steady load";
  return (
    <figure className="m-0 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2" data-design-replay>
      <div className="relative h-[260px] overflow-hidden border border-grid-major bg-white sm:h-[340px]">
        <Scene entities={entities} links={links} view={view} focus={view.show} reduced={reduced} paused={!playing && t < 1} replay={0} maxPackets={32} label={`Your design replayed, ${phase.toLowerCase()}`} />
      </div>
      <figcaption className="flex flex-wrap items-center gap-2">
        <button type="button" className={BTN} onClick={() => { if (t >= 1) setT(0); setPlaying((p) => !p || t >= 1); }}>{playing ? "Pause" : t >= 1 ? "Replay" : "Play"}</button>
        <input type="range" min={0} max={100} value={Math.round(t * 100)} onChange={(e) => { setPlaying(false); setT(Number(e.target.value) / 100); }} aria-label="Replay position" className="min-w-0 flex-1 accent-accent" />
        <span className="t-caption num min-w-40 text-end" aria-live="polite">{phase}</span>
        {queued?.queue && <span className="t-caption w-full">Queue lag on the board follows the real log over {QUEUE_SECONDS} s{queued.queue.scaled ? ", run at a smaller scale with the same load per consumer" : ""}.</span>}
      </figcaption>
    </figure>
  );
}

// Model assumed against what the replay measured, one row a node with something to say.
const COLUMNS = ["Component", "Model assumed", "Replay measured", "In plain words"];

export function Findings({ run, labelOf }: { run: DesignRun; labelOf: (id: string) => string }) {
  const rows = findings(run, labelOf);
  if (!rows.length) return <p className="t-ui text-muted">No cache, queue or store on this board to measure.</p>;
  return (
    <section aria-label="Model against replay" className="grid gap-3">
      <ul className="grid gap-1.5">
        {rows.filter((r) => r.level !== "ok").slice(0, 3).map((r) => <li key={r.id} className={`t-ui border-s-2 ps-3 ${r.level === "bad" ? "border-bad" : "border-[#c2410c]"}`}>{r.line}</li>)}
      </ul>
      {/* A table on wide screens; on phones each row stacks and every value names its column. Display
          changes drop the table's own semantics in some browsers, so the roles are stated. */}
      <table role="table" className="block w-full border-collapse text-sm sm:table">
        <thead role="rowgroup" className="sr-only sm:not-sr-only sm:table-header-group">
          <tr role="row" className="border-b border-ink/20 text-start text-muted">
            {COLUMNS.map((c) => <th key={c} role="columnheader" scope="col" className="py-2 pe-4 text-start font-medium last:pe-0">{c}</th>)}
          </tr>
        </thead>
        <tbody role="rowgroup" className="block sm:table-row-group">
          {rows.map((r) => (
            <tr key={r.id} role="row" className="block border-b border-grid-major py-2.5 align-top sm:table-row sm:py-0">
              <th role="rowheader" scope="row" className="block pb-1 text-start font-semibold sm:table-cell sm:py-2.5 sm:pe-4 sm:font-medium">{labelOf(r.id)}</th>
              {[
                { value: inWords(r.model), look: "num text-muted" },
                { value: r.real, look: `num font-medium ${LEVEL[r.level]}` },
                { value: r.line, look: "" },
              ].map((cell, i) => (
                <td key={COLUMNS[i + 1]} role="cell" className={`block py-0.5 sm:table-cell sm:py-2.5 sm:pe-4 sm:last:pe-0 ${cell.look}`}>
                  <span aria-hidden="true" className="t-caption block font-sans sm:hidden">{COLUMNS[i + 1]}</span>
                  {cell.value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

// What the measured hit rates do to latency, by the model.
function Latency({ run }: { run: DesignRun }) {
  const ops = Object.keys(run.model.ops);
  if (!ops.length || !run.nodes.some((n) => n.cache)) return null;
  return (
    <p className="t-ui">
      With the measured hit rates, the model&apos;s p99 is{" "}
      {ops.map((op, i) => (
        <span key={op}>
          {i > 0 && (i === ops.length - 1 ? " and " : ", ")}
          <span className="num font-semibold">{ms(run.measured.ops[op]?.p99Ms ?? 0)}</span> for {opName(op)} (assumed: <span className="num">{ms(run.model.ops[op].p99Ms)}</span>)
        </span>
      ))}
      .
    </p>
  );
}
