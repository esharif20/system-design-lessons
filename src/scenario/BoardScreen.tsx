"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScenarioApiError, type ScenarioApi } from "./api";
import { ErrorNotice } from "./Notice";
import { RunDrawer } from "./RunDrawer";
import { RevealCards } from "./RevealCards";
import { SplitView } from "./SplitView";
import { ReviewChat } from "./ReviewChat";
import { EndScreen } from "./EndScreen";
import { useAfterSubmit } from "./useAfterSubmit";
import { pruneNotes } from "./persist";
import { analyse } from "@/src/sim";
import { graphHash, type DesignGraph } from "@/src/contracts/graph";
import { inferredCacheAside, nodeLabels, patchParams, patchSdm, sdmOf, type BoardElement } from "./board";
import { TYPE_LABEL } from "./componentMeta";
import { DrillPanel } from "./DrillPanel";
import { EdgeInspector, NodeInspector } from "./Inspector";
import { Palette } from "./Palette";
import { load, save } from "./persist";
import { ReasonPanel } from "./ReasonPanel";
import type { Step } from "./steps";
import { useReducedMotion } from "./useReducedMotion";
import type { ScenarioView } from "./view";
import type { BoardHandle, Selection } from "./Whiteboard";
import { WhiteboardLoader } from "./WhiteboardLoader";

// Phone under 640px, tablet 640 to 1023, desktop from 1024, where the side panels fit beside the board.
function useLayout(): "phone" | "tablet" | "desktop" {
  const [mode, setMode] = useState<"phone" | "tablet" | "desktop">("phone");
  useEffect(() => {
    const tablet = window.matchMedia("(min-width: 640px)");
    const desk = window.matchMedia("(min-width: 1024px)");
    const sync = () => setMode(desk.matches ? "desktop" : tablet.matches ? "tablet" : "phone");
    sync();
    tablet.addEventListener("change", sync);
    desk.addEventListener("change", sync);
    return () => { tablet.removeEventListener("change", sync); desk.removeEventListener("change", sync); };
  }, []);
  return mode;
}

const EMPTY: DesignGraph = { version: 1, nodes: [], edges: [] };

export type SubmitPort = {
  api: ScenarioApi;
  sessionId: string | null;
  ensureSession: () => Promise<string>;
  estimates: Record<string, string>;
  submitted: boolean;
  onSubmitted: (sessionId: string | null) => void; // null: submitted signed out, no session
};

export function BoardScreen({ scenario, step, port }: { scenario: ScenarioView; step: Step; port: SubmitPort }) {
  const reduced = useReducedMotion();
  // The board renders only after the person reaches Draw, never on the server, so the saved attempt
  // can be read once while the state is created rather than in an effect.
  const [saved] = useState(() => load(window.localStorage, scenario.id));
  const initial = saved.elements;
  const [graph, setGraph] = useState<DesignGraph>(EMPTY);
  const [elements, setElements] = useState<readonly BoardElement[]>([]);
  const [selection, setSelection] = useState<Selection>(null);
  const [drill, setDrill] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>(saved.componentNotes);
  const [overall, setOverall] = useState(saved.notes);
  const [bottleneck, setBottleneck] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<"chat" | "grade">("chat");
  const sheetFor = (s: Step) => (s === "reason" || s === "reveal" || s === "review" ? "details" : null);
  const [sheet, setSheet] = useState<"add" | "details" | null>(() => sheetFor(step));
  const layout = useLayout();
  const desktop = layout === "desktop";
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const after = useAfterSubmit({ api: port.api, scenario, sessionId: port.sessionId, graph, submitted: port.submitted });
  const handle = useRef<BoardHandle | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onGraph = useCallback(
    (g: DesignGraph, _w: string[], els: readonly BoardElement[]) => {
      // Excalidraw calls onChange on every update; keep the same object when the design is unchanged.
      setGraph((prev) => (graphHash(prev) === graphHash(g) ? prev : g));
      setElements((prev) => (prev.length === els.length && prev.every((e, i) => e === els[i]) ? prev : els));
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => save(window.localStorage, scenario.id, { elements: els.filter((e) => !e.isDeleted) }), 400);
    },
    [scenario.id],
  );
  // On a phone the details sheet opens when a component is picked and when a step needs the panel.
  // Adjusted while rendering when the selection or step changes (React's pattern for state that
  // follows a prop), instead of an effect that renders twice.
  const [seen, setSeen] = useState({ selection, step });
  if (seen.selection !== selection || seen.step !== step) {
    if (seen.step !== step) setSheet(sheetFor(step));
    else if (selection) setSheet("details");
    setSeen({ selection, step });
  }
  const onHandle = useCallback((h: BoardHandle) => { handle.current = h; }, []);

  // Live utilisation at the busiest test case; analytical, so cheap enough to run on every edit.
  const util = useMemo(() => {
    const out: Record<string, { u: number; bottleneck: boolean }> = {};
    if (graph.nodes.length === 0) return out;
    const busiest = [...scenario.testCases].sort((a, b) => b.load.rps - a.load.rps)[0];
    try {
      for (const n of analyse(graph, busiest).nodes) out[n.id] = { u: n.utilisation, bottleneck: n.bottleneck };
    } catch {
      // An unfinished design can be unanalysable; show no badges until it is.
    }
    return out;
  }, [graph, scenario.testCases]);

  const elementOf = (sdmId: string) => elements.find((e) => !e.isDeleted && sdmOf(e).id === sdmId);
  const editNode = useCallback((sdmId: string, fn: (e: BoardElement) => BoardElement) => {
    const el = elements.find((e) => !e.isDeleted && sdmOf(e).id === sdmId);
    if (el) handle.current?.patch(el.id, fn);
  }, [elements]);
  const setNote = (id: string, t: string) => {
    setNotes((n) => {
      const next = { ...n, [id]: t };
      save(window.localStorage, scenario.id, { componentNotes: next });
      return next;
    });
  };
  const startDrill = (sdmId: string) => {
    setDrill(sdmId);
    const el = elementOf(sdmId);
    if (el) handle.current?.focus(el.id);
  };
  const endDrill = () => { setDrill(null); handle.current?.overview(); };

  const node = (id: string | null) => graph.nodes.find((n) => n.id === id);
  const drillNode = node(drill);
  const selNode = selection?.kind === "node" ? node(selection.sdmId) : undefined;
  const selEdge = selection?.kind === "edge" ? graph.edges.find((e) => e.id === selection.sdmId) : undefined;
  // The names the person sees on the board, so warnings say "Load balancer", never an id.
  const label = useMemo(() => nodeLabels(elements, (id) => { const n = graph.nodes.find((x) => x.id === id); return n ? TYPE_LABEL[n.type] : id; }), [elements, graph]);
  const onNodeParam = useCallback((id: string) => (k: string, v: number | undefined) => editNode(id, (e) => patchParams(e, k, v)), [editNode]);
  const onNodeProfile = useCallback((id: string) => (p: string) => editNode(id, (e) => patchSdm(e, { profile: p })), [editNode]);

  async function submit() {
    setSubmitting(true);
    setSubmitError(null);
    try {
      const sid = await port.ensureSession();
      const estimates = Object.fromEntries(Object.entries(port.estimates).filter(([, v]) => v.trim() !== "" && Number.isFinite(Number(v))).map(([k, v]) => [k, Number(v)]));
      await port.api.submit({ sessionId: sid, graph, notesMd: overall, componentNotes: pruneNotes(notes, graph.nodes.map((n) => n.id)), estimates });
      port.onSubmitted(sid);
    } catch (e) {
      // Signed out: the design is fixed in the page and the references open, but there is no AI review or grade.
      if (e instanceof ScenarioApiError && e.code === "auth_required") port.onSubmitted(null);
      else setSubmitError(e);
    } finally {
      setSubmitting(false);
    }
  }

  const pins = Object.fromEntries((after.grade?.rubric ?? []).filter((r) => r.component).map((r) => [r.component!, r.critique]));
  const openRef = after.refs?.find((r) => r.id === open) ?? null;
  const bestRef = after.refs?.length ? [...after.refs].sort((a, b) => b.rank - a.rank)[0].id : undefined;


  const inspector = (
    <>
        {drillNode ? (
          <DrillPanel node={drillNode} note={notes[drillNode.id] ?? ""} onNote={(t) => setNote(drillNode.id, t)} onProfile={onNodeProfile(drillNode.id)} onParam={onNodeParam(drillNode.id)} onBack={endDrill} />
        ) : selNode ? (
          <NodeInspector node={selNode} util={util[selNode.id]?.u} onProfile={onNodeProfile(selNode.id)} onParam={onNodeParam(selNode.id)} onDrill={() => startDrill(selNode.id)} />
        ) : selEdge && selection ? (
          <EdgeInspector
            edge={selEdge}
            fromLabel={label(selEdge.from)}
            toLabel={label(selEdge.to)}
            inferred={inferredCacheAside(elements, graph).get(selEdge.id)}
            onPatch={(p) => handle.current?.patch(selection.elementId, (e) => patchSdm(e, p))}
          />
        ) : (
          <p className="text-sm text-neutral-600">Add components from the component bar, then connect them with arrows. Select a box or an arrow to tune it. Double-click a box to zoom in and write your reasoning for it.</p>
        )}
        {step === "reason" && (
          <ReasonPanel notes={overall} onNotes={(t) => { setOverall(t); save(window.localStorage, scenario.id, { notes: t }); }} />
        )}
        {step === "reason" && (
          <div className="mt-4">
            <button type="button" onClick={submit} disabled={submitting || graph.nodes.length === 0} className="w-full bg-[#004add] px-4 py-2 text-white disabled:opacity-50">{submitting ? "Submitting" : "Submit my design"}</button>
            <p className="mt-1 text-xs text-neutral-500">Once submitted the design is fixed and the reference designs are shown. The AI review and grade need a GitHub sign-in.</p>
            {submitError !== null && <div className="mt-2"><ErrorNotice error={submitError} /></div>}
          </div>
        )}
        {step === "reveal" && (after.refs ? <RevealCards refs={after.refs} onOpen={setOpen} /> : after.error ? <ErrorNotice error={after.error} /> : <p className="text-sm text-neutral-600">Loading the reference designs</p>)}
        {step === "review" && !port.sessionId && <ErrorNotice error={new ScenarioApiError("auth_required", "", 401)} />}
        {step === "review" && port.sessionId && (
          <div className="flex h-full flex-col">
            <div role="tablist" className="mb-3 flex gap-1 text-sm">
              {(["chat", "grade"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`border px-3 py-1 ${tab === t ? "border-[#004add] bg-[#004add] text-white" : "border-neutral-300"}`}>{t === "chat" ? "Reviewer" : "Grade"}</button>)}
            </div>
            <div className="min-h-0 flex-1">
              {tab === "chat" ? <ReviewChat sessionId={port.sessionId} /> : after.grade ? <EndScreen grade={after.grade} bestReferenceId={bestRef} nodeLabel={(id) => label(id)} /> : after.error ? <ErrorNotice error={after.error} /> : <p className="text-sm text-neutral-600">Marking your design</p>}
            </div>
          </div>
        )}
    </>
  );
  const board = (
    <div className="relative min-h-0 min-w-0 flex-1 bg-white/60">
      <WhiteboardLoader initial={initial} utilisation={bottleneck && step === "run" ? Object.fromEntries(Object.entries(util).map(([k, v]) => [k, { ...v, bottleneck: k === bottleneck }])) : util} bottleneckGlow={step === "run" && bottleneck !== null} pins={step === "review" ? pins : undefined} onGraph={onGraph} onSelect={setSelection} onDrill={startDrill} onHandle={onHandle} reducedMotion={reduced} locked={port.submitted} />
      {step === "run" && <RunDrawer scenario={scenario} graph={graph} labelOf={label} onBottleneck={setBottleneck} />}
      {openRef && <SplitView mineElements={elements.filter((e) => !e.isDeleted) as unknown[]} mineResult={after.mine} reference={openRef} refResult={after.refResults[openRef.id] ?? null} compare={after.compare} onClose={() => setOpen(null)} />}
    </div>
  );

  // Wide: palette 220 / board / inspector 340. Narrower: the board is full-bleed and both side panels are bottom sheets.
  if (desktop) {
    return (
      <div className="flex min-h-0 flex-1">
        <Palette palette={scenario.palette} onAdd={(t) => handle.current?.add(t)} />
        {board}
        <aside className="w-[340px] shrink-0 overflow-y-auto border-s border-neutral-200 bg-white p-4" aria-label="Inspector">{inspector}</aside>
      </div>
    );
  }
  const selected = drillNode ?? selNode ?? selEdge;
  const tablet = layout === "tablet";
  return (
    <div className={`flex min-h-0 flex-1 ${tablet ? "flex-row" : "flex-col"}`}>
      {tablet && <Palette rail palette={scenario.palette} onAdd={(t) => handle.current?.add(t)} />}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {board}
      <div className="flex shrink-0 gap-2 border-t border-neutral-200 bg-white p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {!tablet && <button type="button" onClick={() => setSheet(sheet === "add" ? null : "add")} aria-expanded={sheet === "add"} className="min-h-11 flex-1 rounded-xl border border-[#004add] bg-[#004add] px-3 text-base font-semibold text-white active:scale-[0.97]">+ Components</button>}
        <button type="button" onClick={() => setSheet(sheet === "details" ? null : "details")} aria-expanded={sheet === "details"} className="min-h-11 flex-1 rounded-xl border border-neutral-300 bg-white px-3 text-base font-semibold active:scale-[0.97]">
          {selected ? "Settings" : "Details"}
        </button>
      </div>
      {sheet && (
        <section aria-label={sheet === "add" ? "Components" : "Inspector"} className="starting:translate-y-full fixed inset-x-0 bottom-0 z-40 flex max-h-[65dvh] flex-col rounded-t-2xl border-t border-neutral-200 bg-white shadow-[0_-8px_30px_rgba(20,24,31,0.14)] transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none">
          <div className="flex shrink-0 items-center justify-between px-4 pt-3">
            <span aria-hidden className="mx-auto h-1 w-10 rounded-full bg-neutral-300" />
          </div>
          <div className="flex shrink-0 items-center justify-between px-4 pb-1">
            <h2 className="text-base font-semibold">{sheet === "add" ? "Add a component" : "Details"}</h2>
            <button type="button" onClick={() => setSheet(null)} className="min-h-11 min-w-11 rounded-lg px-3 text-base font-medium text-[#004add]">Done</button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
            {sheet === "add" ? <Palette sheet palette={scenario.palette} onAdd={(t) => { handle.current?.add(t); setSheet(null); }} /> : <div className="px-4 pb-4">{inspector}</div>}
          </div>
        </section>
      )}
      </div>
    </div>
  );
}