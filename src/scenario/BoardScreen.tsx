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
import { boardToGraph, inferredCacheAside, nodeLabels, patchParams, patchSdm, sdmOf, type BoardElement } from "./board";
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
  const [initial, setInitial] = useState<unknown[] | null>(null);
  const [graph, setGraph] = useState<DesignGraph>(EMPTY);
  const [elements, setElements] = useState<readonly BoardElement[]>([]);
  const [selection, setSelection] = useState<Selection>(null);
  const [drill, setDrill] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [overall, setOverall] = useState("");
  const [bottleneck, setBottleneck] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<"chat" | "grade">("chat");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const after = useAfterSubmit({ api: port.api, scenario, sessionId: port.sessionId, graph, submitted: port.submitted });
  const handle = useRef<BoardHandle | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const s = load(window.localStorage, scenario.id);
    setNotes(s.componentNotes);
    setOverall(s.notes);
    setInitial(s.elements);
  }, [scenario.id]);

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
  const editNode = (sdmId: string, fn: (e: BoardElement) => BoardElement) => {
    const el = elementOf(sdmId);
    if (el) handle.current?.patch(el.id, fn);
  };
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
  const onNodeParam = (id: string) => (k: string, v: number | undefined) => editNode(id, (e) => patchParams(e, k, v));
  const onNodeProfile = (id: string) => (p: string) => editNode(id, (e) => patchSdm(e, { profile: p }));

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

  if (initial === null) return <div className="grid flex-1 place-items-center font-mono text-sm text-neutral-500">Loading your board</div>;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto md:flex-row md:overflow-visible">
      <Palette palette={scenario.palette} onAdd={(t) => handle.current?.add(t)} />
      <div className="relative h-[60vh] min-w-0 shrink-0 bg-white/60 md:h-auto md:flex-1">
        <WhiteboardLoader initial={initial} utilisation={bottleneck && step === "run" ? Object.fromEntries(Object.entries(util).map(([k, v]) => [k, { ...v, bottleneck: k === bottleneck }])) : util} bottleneckGlow={step === "run" && bottleneck !== null} pins={step === "review" ? pins : undefined} onGraph={onGraph} onSelect={setSelection} onDrill={startDrill} onHandle={onHandle} reducedMotion={reduced} locked={port.submitted} />
        {step === "run" && <RunDrawer scenario={scenario} graph={graph} labelOf={label} onBottleneck={setBottleneck} />}
        {openRef && <SplitView mineElements={elements.filter((e) => !e.isDeleted) as unknown[]} mineResult={after.mine} reference={openRef} refResult={after.refResults[openRef.id] ?? null} compare={after.compare} onClose={() => setOpen(null)} />}
      </div>
      <aside className="w-full shrink-0 border-t border-neutral-300 bg-white p-4 md:w-80 md:overflow-y-auto md:border-l md:border-t-0" aria-label="Inspector">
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
          <p className="text-sm text-neutral-600">Add components from the left, then connect them with arrows. Select a box or an arrow to tune it. Double-click a box to zoom in and write your reasoning for it.</p>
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
      </aside>
    </div>
  );
}
