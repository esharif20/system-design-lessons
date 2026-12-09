"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { analyse } from "@/src/sim";
import { graphHash, type DesignGraph } from "@/src/contracts/graph";
import { boardToGraph, inferredCacheAside, patchParams, patchSdm, sdmOf, type BoardElement } from "./board";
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

export function BoardScreen({ scenario, step, rightExtra }: { scenario: ScenarioView; step: Step; rightExtra?: React.ReactNode }) {
  const reduced = useReducedMotion();
  const [initial, setInitial] = useState<unknown[] | null>(null);
  const [graph, setGraph] = useState<DesignGraph>(EMPTY);
  const [elements, setElements] = useState<readonly BoardElement[]>([]);
  const [selection, setSelection] = useState<Selection>(null);
  const [drill, setDrill] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [overall, setOverall] = useState("");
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
  const label = (id: string) => { const n = node(id); return n ? TYPE_LABEL[n.type] : id; };
  const onNodeParam = (id: string) => (k: string, v: number | undefined) => editNode(id, (e) => patchParams(e, k, v));
  const onNodeProfile = (id: string) => (p: string) => editNode(id, (e) => patchSdm(e, { profile: p }));

  if (initial === null) return <div className="grid flex-1 place-items-center font-mono text-sm text-neutral-500">Loading your board</div>;

  return (
    <div className="flex min-h-0 flex-1">
      <Palette palette={scenario.palette} onAdd={(t) => handle.current?.add(t)} />
      <div className="relative min-w-0 flex-1 bg-white/60">
        <WhiteboardLoader initial={initial} utilisation={util} bottleneckGlow={false} onGraph={onGraph} onSelect={setSelection} onDrill={startDrill} onHandle={onHandle} reducedMotion={reduced} />
      </div>
      <aside className="w-80 shrink-0 overflow-y-auto border-l border-neutral-300 bg-white p-4" aria-label="Inspector">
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
        {rightExtra}
      </aside>
    </div>
  );
}
