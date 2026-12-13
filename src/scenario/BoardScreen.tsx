"use client";
import { primary } from "@/src/ui/Button";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RevisitPills } from "./RevisitPills";
import { ScenarioApiError, type ScenarioApi } from "./api";
import { ErrorNotice } from "./Notice";
import { RunDrawer } from "./RunDrawer";
import { loadPredictions, submittablePredictions } from "./runs";
import { RevealCards } from "./RevealCards";
import { SplitView } from "./SplitView";
import { ReviewChat } from "./ReviewChat";
import { recordSubmitted } from "./recordSubmit";
import { VariantBar } from "./VariantBar";
import { EndScreen } from "./EndScreen";
import { WhatAboutB } from "@/src/slices/WhatAboutB";
import { useAfterSubmit } from "./useAfterSubmit";
import { pruneNotes } from "./persist";
import { boardLoad } from "./boardLoad";
import { graphHash, type DesignGraph } from "@/src/contracts/graph";
import type { DataModel, ScenarioPublic } from "@/src/contracts/scenario";
import type { Skeleton } from "@/src/whiteboard/palette";
import { entityOf, storeKindOf } from "@/src/whiteboard/toModel";
import { useBoardReadBack } from "./WhiteboardReadBack";
import { boardToModel, inferredCacheAside, nodeLabels, patchEntity, patchParams, patchSdm, patchStoreKind, sdmOf, storesOnBoard, type BoardElement } from "./board";
import { TYPE_LABEL } from "./componentMeta";
import { DrillPanel } from "./DrillPanel";
import { EdgeInspector, NodeInspector } from "./Inspector";
import { hitsOf, withWork } from "./work";
import { Palette } from "./Palette";
import { EntityInspector, StoreKind } from "./ModelInspector";
import { ModelRun } from "./ModelRun";
import { LiveCounts } from "./ModelResults";
import { fitPanels, loadPanels, savePanels, type Panels } from "./panels";
import { load, save } from "./persist";
import { ReasonPanel } from "./ReasonPanel";
import { FollowUps } from "./InterviewerAsks";
import type { Step } from "./steps";
import { useReducedMotion } from "./useReducedMotion";
import type { ScenarioView } from "./view";
import type { BoardHandle, EntitySelection, Selection } from "./Whiteboard";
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

// A full-height handle on the board's edge: a clear target, and a button for the keyboard.
function PanelHandle({ side, collapsed, name, controls, onToggle }: { side: "start" | "end"; collapsed: boolean; name: string; controls: string; onToggle: () => void }) {
  const pointsRight = side === "start" ? collapsed : !collapsed;
  const label = `${collapsed ? "Show" : "Hide"} ${name}`;
  return (
    <button type="button" onClick={onToggle} aria-label={label} title={label} aria-expanded={!collapsed} aria-controls={controls} className="grid w-6 shrink-0 place-items-center border-x border-grid-major bg-paper text-muted transition-colors hover:bg-[#eef0fb] hover:text-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent">
      <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={pointsRight ? "m9 5 7 7-7 7" : "m15 5-7 7 7 7"} /></svg>
    </button>
  );
}

export type SubmitPort = {
  api: ScenarioApi;
  sessionId: string | null;
  ensureSession: () => Promise<string>;
  estimates: Record<string, string>;
  submitted: boolean;
  onSubmitted: (sessionId: string | null) => void; // null: submitted signed out, no session
  onGraph?: (graph: DesignGraph, labelOf: (nodeId: string) => string) => void; // GH-93: build mode runs the board itself
  onShowNode?: (show: (nodeId: string) => void) => void; // GH-97: lets the host point at a box on the board
  // GH-108, the guided first run: what an empty board starts with, the board itself, and its drawing.
  starter?: Skeleton[];
  onBoard?: (board: BoardHandle) => void;
  onElements?: (elements: readonly BoardElement[]) => void;
};

// `compact` (slice build mode, GH-93): the board shares the screen with a pinned doc, so the palette
// starts as a labelled rail and the details panel stays folded until something is selected. The
// person's saved panel preference is neither read nor changed. The panel lies over the board, which
// never shrinks under it, and Escape or a press on empty board closes it (GH-121).
// `tour` (GH-121): the boxes its step is about, which the view keeps clear of everything. The details
// panel opens for a selection only.
export function BoardScreen({ scenario, step, port, compact = false, foldDetails = 0, refit = 0, tour }: { scenario: ScenarioView; step: Step; port: SubmitPort; compact?: boolean; foldDetails?: number; refit?: number; tour?: { boxes: readonly string[]; cardPx: number } }) {
  const reduced = useReducedMotion();
  // The board renders only after the person reaches Draw, never on the server, so the saved attempt
  // can be read once while the state is created rather than in an effect.
  const [saved] = useState(() => load(window.localStorage, scenario.id));
  const initial = saved.elements;
  const [graph, setGraph] = useState<DesignGraph>(EMPTY);
  const [elements, setElements] = useState<readonly BoardElement[]>([]);
  const [boardWarnings, setBoardWarnings] = useState<string[]>([]); // blank boxes, free text, loose arrows
  const [selection, setSelection] = useState<Selection>(null);
  const [entity, setEntity] = useState<EntitySelection>(null);
  const [panels, setPanels] = useState<Panels>(() => (compact ? { palette: true, inspector: true } : loadPanels(window.localStorage)));
  // GH-117: what the side panels and the board share, so the board keeps its least width.
  const [row, setRow] = useState<HTMLDivElement | null>(null);
  const [room, setRoom] = useState<{ width: number; left: number; rem: number } | null>(null);
  useEffect(() => {
    if (!row || typeof ResizeObserver === "undefined") return;
    const seen = new ResizeObserver(([e]) => {
      const width = Math.round(e.contentRect.width);
      if (width) setRoom({ width, left: Math.round(row.getBoundingClientRect().left), rem: parseFloat(getComputedStyle(document.documentElement).fontSize) || 16 });
    });
    seen.observe(row);
    return () => seen.disconnect();
  }, [row]);
  const beside = fitPanels(room?.width ?? null, panels, compact, room?.rem, room?.left);
  const fitted = compact && beside.inspector !== "hidden" ? { ...beside, inspector: "over" as const, detailsPx: 20 * (room?.rem ?? 16) } : beside;
  const toggle = (k: keyof Panels) => {
    const shown = k === "palette" ? fitted.palette !== "rail" : fitted.inspector !== "hidden";
    const next = { ...panels, [k]: shown };
    // With no room for both, opening the component bar puts the details away.
    setPanels(k === "palette" && !shown && !fitted.bothFit ? { ...next, inspector: true } : next);
    if (!compact) savePanels(window.localStorage, next);
  };
  // The host (build mode) bumps `foldDetails` when it needs the width, such as to show results.
  const [folded, setFolded] = useState(foldDetails);
  if (folded !== foldDetails) {
    setFolded(foldDetails);
    setPanels((p) => ({ ...p, inspector: true }));
  }
  // Scenarios graded by model (ADR 0009) have a domain: cards on the board stand for its entities.
  const domain = scenario.grading === "model" ? scenario.domain : undefined;
  const [submittedModel, setSubmittedModel] = useState<DataModel | null>(null);
  const [drill, setDrill] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>(saved.componentNotes);
  const [overall, setOverall] = useState(saved.notes);
  const setOverallNotes = (t: string) => { setOverall(t); save(window.localStorage, scenario.id, { notes: t }); };
  const [bottleneck, setBottleneck] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<"chat" | "grade">("chat");
  const sheetFor = (s: Step) => (s === "reason" || s === "reveal" || s === "review" ? "details" : null);
  const [sheet, setSheet] = useState<"add" | "details" | null>(() => sheetFor(step));
  const layout = useLayout();
  const desktop = layout === "desktop";
  const [submitting, setSubmitting] = useState(false);
  const [ownerOnly, setOwnerOnly] = useState(false); // signed in, but AI is not open to this account
  const [submitError, setSubmitError] = useState<unknown>(null);
  const after = useAfterSubmit({ api: port.api, scenario, sessionId: port.sessionId, graph, submitted: port.submitted });
  const handle = useRef<BoardHandle | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<(() => void) | null>(null); // the save the timer will run

  // Build mode starts with the client already drawn: nothing runs without one.
  const needsClient = useRef(compact && initial.length === 0 && !port.starter);
  const boardRef = useRef<HTMLDivElement>(null);
  const onGraph = useCallback(
    (drawn: DesignGraph, warnings: string[], els: readonly BoardElement[]) => {
      const g = withWork(drawn, { work: scenario.work, cases: scenario.testCases });
      // A hidden board (build mode's other phone tabs) has no size, and would place it off screen.
      if (needsClient.current && handle.current && boardRef.current?.clientWidth) {
        needsClient.current = false;
        if (els.length === 0) handle.current.add("client");
      }
      setBoardWarnings((prev) => (prev.join("\n") === warnings.join("\n") ? prev : warnings));
      // Excalidraw calls onChange on every update; keep the same object when the design is unchanged.
      setGraph((prev) => (graphHash(prev) === graphHash(g) ? prev : g));
      setElements((prev) => (prev.length === els.length && prev.every((e, i) => e === els[i]) ? prev : els));
      if (timer.current) clearTimeout(timer.current);
      pending.current = () => save(window.localStorage, scenario.id, { elements: els.filter((e) => !e.isDeleted) });
      timer.current = setTimeout(() => { pending.current?.(); pending.current = null; }, 400);
    },
    [scenario.id, scenario.work, scenario.testCases],
  );
  // Leaving the board saves at once rather than leaving a timer to fire after the page has gone.
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    pending.current?.();
    pending.current = null;
  }, []);
  // On a phone the details sheet opens when a component is picked and when a step needs the panel.
  // Adjusted while rendering when the selection or step changes (React's pattern for state that
  // follows a prop), instead of an effect that renders twice.
  const [seen, setSeen] = useState({ selection, entity, step });
  if (seen.selection !== selection || seen.entity !== entity || seen.step !== step) {
    if (seen.step !== step) {
      setSheet(sheetFor(step));
      // These steps live in the right panel, so it opens for them; the saved preference is kept.
      if (sheetFor(step)) setPanels((p) => ({ ...p, inspector: false }));
    } else if (selection || entity) setSheet("details");
    else if (tour) setSheet(null);
    // Compact: the details panel opens with a selection and folds again when it clears.
    if (compact && (seen.selection !== selection || seen.entity !== entity)) setPanels((p) => ({ ...p, inspector: !(selection || entity) }));
    setSeen({ selection, entity, step });
  }
  // Brings the design back into view once Excalidraw has measured the board's new size. A hidden board
  // has no size to fit. Wide boards keep a readable zoom; a phone shows the whole design to pick from.
  const tourFit = useRef<(() => void) | null>(null); // set while the tour says what to show
  const fit = useCallback(() => {
    const t = setTimeout(() => { 
      if (!boardRef.current?.clientWidth) return;
      if (tourFit.current) tourFit.current();
      else handle.current?.overview(desktop ? 0.5 : undefined);
    }, 150);
    return () => clearTimeout(t);
  }, [desktop]);
  const fitRef = useRef(fit);
  useEffect(() => { fitRef.current = fit; }, [fit]);
  // A saved board is fitted once it is both loaded and on screen: on a phone it starts behind another tab.
  const opening = useRef({ loaded: false, done: initial.length === 0 });
  const openOnce = useCallback(() => {
    if (opening.current.done || !opening.current.loaded || !boardRef.current?.clientWidth) return;
    opening.current.done = true;
    fitRef.current();
  }, []);
  useEffect(() => {
    if (boardRef.current === null || typeof ResizeObserver === "undefined") return;
    const seen = new ResizeObserver(openOnce);
    seen.observe(boardRef.current);
    return () => seen.disconnect();
  }, [openOnce, layout]);
  useEffect(() => {
    if (elements.length === 0) return;
    opening.current.loaded = true;
    openOnce();
  }, [elements, openOnce]);
  // The host bumps `refit` when it changes the board's size.
  useEffect(() => (refit ? fitRef.current() : undefined), [refit]);
  useEffect(() => {
    if (!compact) return;
    let cancel = () => {};
    const onResize = () => { cancel(); cancel = fitRef.current(); };
    window.addEventListener("resize", onResize);
    return () => { window.removeEventListener("resize", onResize); cancel(); };
  }, [compact]);
  // Runs once no press is down: a board that moves under a press takes the box away from the pointer.
  const pressed = useRef(false);
  const released = useCallback((fn: () => void) => {
    if (!pressed.current) {
      fn();
      return () => {};
    }
    window.addEventListener("pointerup", fn, { once: true });
    return () => window.removeEventListener("pointerup", fn);
  }, []);
  // Picking a box opens the details panel over a compact board, which can cover that box.
  const picked = selection?.kind === "node" ? selection.elementId : null;
  const coveredPx = desktop && fitted.inspector === "over" ? fitted.detailsPx : 0;
  useEffect(() => {
    if (tour || !(compact || coveredPx) || !desktop || !picked) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = released(() => { t = setTimeout(() => handle.current?.keepClear?.(picked, coveredPx), 150); });
    return () => { off(); clearTimeout(t); };
  }, [tour, compact, desktop, picked, coveredPx, released]);
  // The tour: its step's boxes, with whatever is selected, are fitted into what the panel leaves.
  const selNodeId = selection?.kind === "node" ? selection.sdmId : null;
  const selArrow = selection?.kind === "edge" ? graph.edges.find((e) => e.id === selection.sdmId) : undefined;
  const sheetUp = !desktop && sheet === "details";
  const chosenIds = [selNodeId, selArrow?.from, selArrow?.to].filter((x) => x != null);
  // Above a phone's sheet there is room for what is being set, and little else.
  const tourIds = tour && [...new Set(sheetUp && chosenIds.length ? chosenIds : [...tour.boxes, ...chosenIds])].join(" ");
  const cardPx = tour?.cardPx ?? 0; // a strip at the right kept for the tour's card
  const sheetRef = useRef<HTMLElement>(null);
  useEffect(() => {
    tourFit.current = tourIds === undefined ? null : () => {
      handle.current?.show?.(tourIds.split(" "), { right: coveredPx + cardPx, bottom: sheetUp ? (sheetRef.current?.offsetHeight ?? 0) : 0 });
    };
    if (tourIds === undefined) return;
    let cancel = () => {};
    const off = released(() => { cancel = fitRef.current(); });
    return () => { off(); cancel(); };
  }, [tourIds, coveredPx, cardPx, sheetUp, released]);
  const touring = tour !== undefined;
  useEffect(() => {
    if (!compact) return;
    const down = () => { pressed.current = true; };
    const up = () => { pressed.current = false; };
    const key = (e: KeyboardEvent) => {
      // An open list, or a label being typed on the board, takes Escape for itself.
      if (e.key === "Escape" && !(e.target instanceof HTMLElement && e.target.closest("[aria-haspopup=listbox][aria-expanded=true], [role=listbox], .excalidraw-textEditorContainer"))) {
        handle.current?.deselect?.();
        setPanels((p) => (p.inspector ? p : { ...p, inspector: true }));
      }
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [compact]);
  const giveBoard = port.onBoard;
  const onHandle = useCallback((h: BoardHandle) => { handle.current = h; giveBoard?.(h); }, [giveBoard]);

  // Live utilisation at the busiest test case; analytical, so cheap enough to run on every edit.
  const util = useMemo(() => {
    try {
      return graph.nodes.length ? boardLoad(graph, scenario.testCases) : {};
    } catch {
      return {}; // An unfinished design can be unanalysable; show no badges until it is.
    }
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
  const hits = useMemo(() => hitsOf(graph, { work: scenario.work, cases: scenario.testCases }), [graph, scenario.work, scenario.testCases]);
  const selEdge = selection?.kind === "edge" ? graph.edges.find((e) => e.id === selection.sdmId) : undefined;
  // The names the person sees on the board, so warnings say "Load balancer", never an id.
  const label = useMemo(() => nodeLabels(elements, (id) => { const n = graph.nodes.find((x) => x.id === id); return n ? TYPE_LABEL[n.type] : id; }), [elements, graph]);
  // Interview: the board reader's suggestions wait until the learner has run (GH-94).
  const [ran, setRan] = useState(false);
  const readBack = useBoardReadBack({ elements, graph, ops: scenario.testCases[0]?.load.operations ?? [], board: `scenario:${scenario.id}`, labelOf: label, patch: (id, fn) => handle.current?.patch(id, fn), interview: true, ran });
  // GH-93: a host that runs the design itself (slice build mode) hears of every change to it.
  const tellHost = port.onGraph;
  useEffect(() => { tellHost?.(graph, label); }, [tellHost, graph, label]);
  const tellElements = port.onElements;
  useEffect(() => { tellElements?.(elements); }, [tellElements, elements]);
  const showNode = useCallback((nodeId: string) => {
    const el = elements.find((e) => !e.isDeleted && sdmOf(e).id === nodeId);
    if (el) handle.current?.focus(el.id);
  }, [elements]);
  const giveShow = port.onShowNode;
  useEffect(() => { giveShow?.(showNode); }, [giveShow, showNode]);
  const onNodeParam = useCallback((id: string) => (k: string, v: number | undefined) => editNode(id, (e) => patchParams(e, k, v)), [editNode]);
  const model = useMemo(() => (domain ? boardToModel(elements, domain) : null), [elements, domain]);
  const entityEl = entity ? elements.find((e) => e.id === entity.elementId && !e.isDeleted) : undefined;
  const selEl = selNode ? elementOf(selNode.id) : undefined;
  const onNodeProfile = useCallback((id: string) => (p: string) => editNode(id, (e) => patchSdm(e, { profile: p })), [editNode]);

  async function submit() {
    setSubmitting(true);
    setSubmitError(null);
    let fixed = false; // the design was submitted, with or without an account
    try {
      const sid = await port.ensureSession();
      const estimates = Object.fromEntries(Object.entries(port.estimates).filter(([, v]) => v.trim() !== "" && Number.isFinite(Number(v))).map(([k, v]) => [k, Number(v)]));
      await port.api.submit({ sessionId: sid, graph, notesMd: overall, componentNotes: pruneNotes(notes, graph.nodes.map((n) => n.id)), estimates, dataModel: model?.model ?? undefined, predictions: submittablePredictions(loadPredictions(window.localStorage, scenario.id)) });
      setSubmittedModel(model?.model ?? null);
      port.onSubmitted(sid);
      fixed = true;
    } catch (e) {
      // Signed out, or not the owner: the design is fixed in the page and the references open, but
      // there is no AI review or grade.
      if (e instanceof ScenarioApiError && (e.code === "auth_required" || e.code === "owner_only")) {
        setOwnerOnly(e.code === "owner_only");
        setSubmittedModel(model?.model ?? null);
        port.onSubmitted(null);
        fixed = true;
      }
      else setSubmitError(e);
    } finally {
      setSubmitting(false);
      if (fixed) void recordSubmitted(scenario, graph, model?.model ?? null);
    }
  }

  const pins = Object.fromEntries((after.grade?.rubric ?? []).filter((r) => r.component).map((r) => [r.component!, r.critique]));
  const openRef = after.refs?.find((r) => r.id === open) ?? null;
  const bestRef = after.refs?.length ? [...after.refs].sort((a, b) => b.rank - a.rank)[0].id : undefined;


  const inspector = (
    <>
        {entityEl && domain && entityOf(entityEl) ? (
          <EntityInspector entityId={entity!.entityId} domain={domain} card={entityOf(entityEl)!} stores={storesOnBoard(elements, label)} onPatch={(p) => handle.current?.patch(entityEl.id, (e) => patchEntity(e, p))} />
        ) : drillNode ? (
          <DrillPanel node={drillNode} hit={hits.get(drillNode.id)} note={notes[drillNode.id] ?? ""} onNote={(t) => setNote(drillNode.id, t)} onProfile={onNodeProfile(drillNode.id)} onParam={onNodeParam(drillNode.id)} onBack={endDrill} />
        ) : selNode ? (
          <>
            {domain && selNode.type === "database" && selEl && <div className="mb-4"><StoreKind kind={storeKindOf(selEl)} onKind={(k) => handle.current?.patch(selEl.id, (e) => patchStoreKind(e, k))} /></div>}
            <NodeInspector node={selNode} label={label(selNode.id)} hit={hits.get(selNode.id)} util={util[selNode.id]?.u} onProfile={onNodeProfile(selNode.id)} onParam={onNodeParam(selNode.id)} onDrill={() => startDrill(selNode.id)} />
          </>
        ) : selEdge && selection ? (
          <EdgeInspector
            edge={selEdge}
            fromLabel={label(selEdge.from)}
            toLabel={label(selEdge.to)}
            fromType={node(selEdge.from)?.type}
            toType={node(selEdge.to)?.type}
            inferred={inferredCacheAside(elements, graph).get(selEdge.id)}
            brief={touring}
            onPatch={(p) => handle.current?.patch(selection.elementId, (e) => patchSdm(e, p))}
          />
        ) : (
          <p className="text-sm text-neutral-600">Add components from the component bar, then connect them with arrows. Select a box or an arrow to tune it. To write your reasoning for a box, select it and press Enter or use Open notes.</p>
        )}
        {model && !port.submitted && <div className="mt-6 border-t border-grid-major pt-4"><LiveCounts model={model.model} scenario={scenario as unknown as ScenarioPublic} warnings={model.warnings} /></div>}
        {step === "reason" && (
          <>
            {scenario.pairs.length > 0 && scenario.product && scenario.slice && scenario.level && (
              <div className="mb-4"><WhatAboutB pairs={scenario.pairs} graph={graph} cases={scenario.testCases} sliceBase={`slice.${scenario.product.id}.${scenario.slice.id}`} seed={scenario.variant?.seed ?? 1} level={scenario.level} labelOf={label} onShow={showNode} /></div>
            )}
            <FollowUps api={port.api} ensureSession={port.ensureSession} design={model?.model ? { graph, model: model.model } : { graph }} notes={overall} onNotes={setOverallNotes} />
            <ReasonPanel notes={overall} onNotes={setOverallNotes} />
          </>
        )}
        {step === "reason" && (
          // Submit closes the panel, which scrolls on its own, so nothing is cut at the screen's edge.
          <div className="mt-5 border-t border-grid-major pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-4">
            <button type="button" onClick={submit} disabled={submitting || graph.nodes.length === 0} className={primary("md", "w-full")}>{submitting ? "Submitting" : "Submit my design"}</button>
            <p className="mt-1 text-xs text-neutral-500">Once submitted the design is fixed and the reference designs are shown. The AI review and grade need a GitHub sign-in, and are open to the site owner only for now.</p>
            {submitError !== null && <div className="mt-2"><ErrorNotice error={submitError} /></div>}
          </div>
        )}
        {step === "reveal" && ownerOnly && <div className="mb-3"><ErrorNotice error={new ScenarioApiError("owner_only", "", 403)} /></div>}
        {step === "reveal" && after.refs && scenario.revealLine && <p className="mb-3 text-sm font-medium" data-testid="reveal-line">{scenario.revealLine}</p>}
        {step === "reveal" && (after.refs ? <RevealCards refs={after.refs} onOpen={setOpen} /> : after.error ? <ErrorNotice error={after.error} /> : <p className="text-sm text-neutral-600">Loading the reference designs</p>)}
        {(step === "reveal" || step === "review") && <div className="mb-4"><RevisitPills links={scenario.revisit} /></div>}
        {step === "review" && <VariantBar variant={scenario.variant} className="mb-4" />}
        {step === "review" && !port.sessionId && <ErrorNotice error={ownerOnly ? new ScenarioApiError("owner_only", "", 403) : new ScenarioApiError("auth_required", "", 401)} />}
        {step === "review" && port.sessionId && (
          <div className="flex h-full flex-col">
            <div role="tablist" className="mb-3 inline-flex gap-0.5 rounded-lg border border-grid-major bg-[#f3f5f9] p-0.5 text-sm">
              {(["chat", "grade"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`min-h-9 rounded-md px-3 font-medium transition-colors duration-150 ${tab === t ? "bg-accent text-white" : "text-muted hover:text-ink"}`}>{t === "chat" ? "Reviewer" : "Grade"}</button>)}
            </div>
            <div className="min-h-0 flex-1">
              {tab === "chat" ? <ReviewChat sessionId={port.sessionId} /> : after.grade ? <EndScreen grade={after.grade} bestReferenceId={bestRef} nodeLabel={(id) => label(id)} scenario={{ ...scenario, referenceSolutions: after.refs ?? [] } as unknown as ScenarioPublic} dataModel={submittedModel} /> : after.error ? <ErrorNotice error={after.error} /> : <p className="text-sm text-neutral-600">Marking your design</p>}
            </div>
          </div>
        )}
    </>
  );
  const board = (
    <div ref={boardRef} className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-white/60">
      {/* The run panel sits under the board, not over it, so zoom and undo stay in reach. */}
      <div className="relative min-h-0 flex-1">
      <WhiteboardLoader initial={initial} starter={port.starter} utilisation={bottleneck && step === "run" ? Object.fromEntries(Object.entries(util).map(([k, v]) => [k, { ...v, bottleneck: k === bottleneck }])) : util} bottleneckGlow={step === "run" && bottleneck !== null} pins={step === "review" ? pins : undefined} onGraph={onGraph} onSelect={setSelection} onDrill={startDrill} domain={domain} onEntity={setEntity} onHandle={onHandle} reducedMotion={reduced} locked={port.submitted} readBack={domain ? undefined : readBack.props} />
      </div>
      {step === "run" && domain && <ModelRun scenario={scenario} model={model?.model ?? null} warnings={model?.warnings ?? []} />}
      {step === "run" && scenario.testCases.length > 0 && <RunDrawer scenario={scenario} graph={graph} labelOf={label} boardWarnings={boardWarnings} onBottleneck={setBottleneck} onRan={() => { setRan(true); readBack.logRun(); handle.current?.reveal(); }} />}
      {openRef && <SplitView mineElements={elements.filter((e) => !e.isDeleted) as unknown[]} mineGraph={graph} testCaseLabel={scenario.testCases[0]?.label} mineResult={after.refResults[openRef.id] ? after.mine : null} reference={openRef} refResult={after.refResults[openRef.id] ?? null} compare={after.compare} status={after.error ? "These designs could not be run, so there are no numbers to compare." : "Running both designs. This takes a few seconds."} note="From the run that checks and grades your design, at typical prices and speeds." onClose={() => setOpen(null)} />}
    </div>
  );

  // Wide: palette / board / inspector, the side widths in rem so they grow on large screens. Narrower: the board is full-bleed and both side panels are bottom sheets.
  if (desktop) {
    return (
      <div ref={setRow} className="relative flex min-h-0 flex-1">
        <div id="component-bar" className="flex shrink-0">
          <Palette rail={fitted.palette !== "beside"} labelled={compact} palette={scenario.palette} onAdd={(t) => handle.current?.add(t)} />
          {(fitted.palette === "over" || fitted.palette === "left") && (
            <div className={`absolute inset-y-0 z-30 flex shadow-[0_0_24px_rgba(20,24,31,0.14)] ${fitted.palette === "left" ? "end-full" : compact ? "start-[6.25rem]" : "start-[4.9375rem]"}`}>
              <Palette palette={scenario.palette} onAdd={(t) => handle.current?.add(t)} />
            </div>
          )}
        </div>
        <PanelHandle side="start" collapsed={fitted.palette === "rail"} name="component bar" controls="component-bar" onToggle={() => toggle("palette")} />
        {board}
        {!tour && <PanelHandle side="end" collapsed={fitted.inspector === "hidden"} name="details panel" controls="inspector" onToggle={() => toggle("inspector")} />}
        <aside id="inspector" hidden={fitted.inspector === "hidden"} style={{ width: fitted.detailsPx }} className={`overflow-y-auto bg-paper p-4 ${fitted.inspector === "beside" || fitted.inspector === "hidden" ? "shrink-0" : `absolute inset-y-0 z-30 border-grid-major shadow-[0_0_24px_rgba(20,24,31,0.14)] ${fitted.inspector === "left" ? "end-full border-e" : `${tour ? "end-0" : "end-6"} border-s`}`}`} aria-label="Inspector">
          {/* Its handle is across the board, so it closes from here too. */}
          {fitted.inspector === "left" && <div className="-mt-2 mb-1 flex justify-end"><button type="button" onClick={() => toggle("inspector")} className="min-h-9 rounded-md px-3 text-sm font-medium text-accent">Close</button></div>}
          {tour && <div className="-mt-2 mb-1 flex justify-end"><button type="button" onClick={() => handle.current?.deselect?.()} className="min-h-11 rounded-md px-3 text-sm font-medium text-accent">Close</button></div>}
          {inspector}</aside>
      </div>
    );
  }
  const selected = drillNode ?? selNode ?? selEdge;
  const tablet = layout === "tablet";
  return (
    <div className={`flex min-h-0 flex-1 ${tablet ? "flex-row" : "flex-col"} ${tour ? "relative overflow-clip" : ""}`}>
      {tablet && <Palette rail palette={scenario.palette} onAdd={(t) => handle.current?.add(t)} />}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {board}
      {!tour && <div className="flex shrink-0 gap-2 border-t border-neutral-200 bg-white p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {!tablet && <button type="button" onClick={() => setSheet(sheet === "add" ? null : "add")} aria-expanded={sheet === "add"} className="min-h-11 flex-1 rounded-xl border border-[#004add] bg-[#004add] px-3 text-base font-semibold text-white active:scale-[0.97]">+ Components</button>}
        <button type="button" onClick={() => setSheet(sheet === "details" ? null : "details")} aria-expanded={sheet === "details"} className="min-h-11 flex-1 rounded-xl border border-neutral-300 bg-white px-3 text-base font-semibold active:scale-[0.97]">
          {selected ? "Settings" : "Details"}
        </button>
      </div>}
      {sheet && (
        // In the tour it stays inside the board's own area, so it never reaches the card above.
        <section ref={sheetRef} aria-label={sheet === "add" ? "Components" : "Inspector"} className={`starting:translate-y-full ${tour ? "absolute max-h-[62%]" : "fixed max-h-[65dvh]"} inset-x-0 bottom-0 z-40 flex flex-col rounded-t-2xl border-t border-neutral-200 bg-white shadow-[0_-8px_30px_rgba(20,24,31,0.14)] transition-transform duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none`}>
          <div className="flex shrink-0 items-center justify-between px-4 pt-3">
            <span aria-hidden className="mx-auto h-1 w-10 rounded-full bg-neutral-300" />
          </div>
          <div className="flex shrink-0 items-center justify-between px-4 pb-1">
            <h2 className="text-base font-semibold">{sheet === "add" ? "Add a component" : "Details"}</h2>
            <button type="button" onClick={() => { setSheet(null); if (tour) handle.current?.deselect?.(); }} className="min-h-11 min-w-11 rounded-lg px-3 text-base font-medium text-[#004add]">Done</button>
          </div>
          <div className="relative min-h-0 flex-1 overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))]">
            {sheet === "add" ? <Palette sheet palette={scenario.palette} onAdd={(t) => { handle.current?.add(t); setSheet(null); }} /> : <div className="px-4 pb-4">{inspector}</div>}
          </div>
        </section>
      )}
      </div>
    </div>
  );
}