"use client";
// Excalidraw, client only. Loaded through WhiteboardLoader (next/dynamic, ssr: false) so it never
// reaches the server or the other pages.
import "@excalidraw/excalidraw/index.css";
import { convertToExcalidrawElements, Excalidraw, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentType } from "@/src/contracts/components";
import type { DesignGraph } from "@/src/contracts/graph";
import { createComponent } from "@/src/whiteboard/palette";
import { boardToGraph, nextSlot, sdmOf, type BoardElement } from "./board";
import { TYPE_LABEL } from "./componentMeta";
import { DRAG_TYPE } from "./Palette";

export type BoardHandle = {
  add: (t: ComponentType, at?: { clientX: number; clientY: number }) => void;
  patch: (elementId: string, fn: (e: BoardElement) => BoardElement) => void;
  focus: (elementId: string) => void;
  overview: () => void;
};
export type Selection = { elementId: string; kind: "node" | "edge"; sdmId: string } | null;
type View = { scrollX: number; scrollY: number; zoom: number };

export type WhiteboardProps = {
  initial: unknown[];
  utilisation: Record<string, { u: number; bottleneck: boolean }>; // by node id
  bottleneckGlow: boolean;
  pins?: Record<string, string>; // critique text by node id, shown beside that component
  onGraph: (graph: DesignGraph, warnings: string[], elements: readonly BoardElement[]) => void;
  onSelect: (s: Selection) => void;
  onDrill: (sdmId: string) => void;
  onHandle: (h: BoardHandle) => void;
  reducedMotion: boolean;
  locked?: boolean; // after submit the design is fixed
};

export default function Whiteboard({ initial, utilisation, bottleneckGlow, pins = {}, onGraph, onSelect, onDrill, onHandle, reducedMotion, locked }: WhiteboardProps) {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ scrollX: 0, scrollY: 0, zoom: 1 });
  const [boxes, setBoxes] = useState<{ sdmId: string; x: number; y: number; w: number; h: number }[]>([]);
  const selected = useRef<Selection>(null);

  const refresh = useCallback(
    (els: readonly BoardElement[], app: { scrollX: number; scrollY: number; zoom: { value: number }; selectedElementIds: Record<string, boolean> }) => {
      setView((v) => (v.scrollX === app.scrollX && v.scrollY === app.scrollY && v.zoom === app.zoom.value ? v : { scrollX: app.scrollX, scrollY: app.scrollY, zoom: app.zoom.value }));
      const shapes = els.filter((e) => !e.isDeleted && e.type !== "arrow" && sdmOf(e).type);
      const next = shapes.map((e) => ({ sdmId: String(sdmOf(e).id), x: e.x ?? 0, y: e.y ?? 0, w: e.width ?? 0, h: e.height ?? 0 }));
      // Excalidraw fires onChange on every update, so only set state when something moved.
      setBoxes((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      const ids = Object.keys(app.selectedElementIds).filter((k) => app.selectedElementIds[k]);
      let sel: Selection = null;
      if (ids.length === 1) {
        const el = els.find((e) => e.id === ids[0]);
        const s = sdmOf(el);
        if (el && el.type === "arrow") sel = { elementId: el.id, kind: "edge", sdmId: el.id };
        else if (el && s.type) sel = { elementId: el.id, kind: "node", sdmId: String(s.id) };
      }
      if (sel?.elementId !== selected.current?.elementId) {
        selected.current = sel;
        onSelect(sel);
      }
    },
    [onSelect],
  );

  const handle = useCallback((): BoardHandle => {
    const api = () => apiRef.current!;
    const els = () => api().getSceneElements() as unknown as BoardElement[];
    return {
      add(t, at) {
        const slot = nextSlot(els());
        let { x, y } = slot;
        if (at) {
          const rect = wrap.current!.getBoundingClientRect();
          const app = api().getAppState();
          const p = viewportCoordsToSceneCoords({ clientX: at.clientX, clientY: at.clientY }, { ...app, offsetLeft: rect.left, offsetTop: rect.top } as never);
          x = p.x - 70;
          y = p.y - 32;
        }
        const sk = { ...createComponent(t, x, y), strokeColor: "#004add", backgroundColor: "#ffffff", fillStyle: "solid", roughness: 0, strokeWidth: 1, roundness: null, label: { text: TYPE_LABEL[t], fontSize: 16, fontFamily: 2 } };
        const made = convertToExcalidrawElements([sk as never]);
        api().updateScene({ elements: [...api().getSceneElements(), ...made] });
      },
      patch(id, fn) {
        api().updateScene({ elements: api().getSceneElements().map((e) => (e.id === id ? (fn(e as unknown as BoardElement) as never) : e)) });
      },
      focus(id) {
        const el = api().getSceneElements().find((e) => e.id === id);
        if (el) api().scrollToContent(el, { fitToViewport: true, viewportZoomFactor: 0.3, animate: !reducedMotion, duration: 400 });
      },
      overview() {
        const live = api().getSceneElements().filter((e) => !e.isDeleted);
        if (live.length) api().scrollToContent(live, { fitToViewport: true, viewportZoomFactor: 0.85, animate: !reducedMotion, duration: 400 });
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion]);

  useEffect(() => {
    if (apiRef.current) onHandle(handle());
  }, [handle, onHandle]);

  const initialData = useMemo(() => ({ elements: initial as never, appState: { currentItemRoughness: 0, viewBackgroundColor: "transparent" } }), [initial]);
  const onApi = useCallback((a: ExcalidrawImperativeAPI) => {
    apiRef.current = a;
    onHandle(handle());
  }, [handle, onHandle]);
  const onChange = useCallback((elements: readonly unknown[], app: unknown) => {
    const live = elements as readonly BoardElement[];
    const { graph, warnings } = boardToGraph(live);
    onGraph(graph, warnings, live);
    refresh(live, app as never);
  }, [onGraph, refresh]);

  return (
    <div
      ref={wrap}
      className="relative h-full w-full"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        const t = e.dataTransfer.getData(DRAG_TYPE) as ComponentType;
        if (t) {
          e.preventDefault();
          handle().add(t, { clientX: e.clientX, clientY: e.clientY });
        }
      }}
      onDoubleClick={() => {
        if (selected.current?.kind === "node") onDrill(selected.current.sdmId);
      }}
    >
      <Excalidraw
        excalidrawAPI={onApi}
        viewModeEnabled={locked}
        initialData={initialData}
        UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false } }}
        onChange={onChange as never}
      />
      {/* Utilisation badges follow their component as the camera moves. */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden={false}>
        {boxes.filter((b) => pins[b.sdmId]).map((b) => (
          <div key={`pin-${b.sdmId}`} style={{ left: (b.x + b.w + view.scrollX) * view.zoom + 8, top: (b.y + view.scrollY) * view.zoom }} className="pointer-events-auto absolute w-52 border border-[#9a6700] bg-[#fffaf0] p-2 text-xs leading-snug text-neutral-800 shadow-sm">
            {pins[b.sdmId]}
          </div>
        ))}
        {boxes.map((b) => {
          const u = utilisation[b.sdmId];
          if (!u) return null;
          const left = (b.x + view.scrollX) * view.zoom;
          const top = (b.y + view.scrollY) * view.zoom;
          const over = u.u > 1;
          return (
            <div key={b.sdmId} style={{ left, top, width: b.w * view.zoom, height: b.h * view.zoom }} className="absolute">
              {bottleneckGlow && u.bottleneck && <div className="absolute inset-0 animate-pulse border-2 border-[#004add] shadow-[0_0_24px_4px_rgba(0,74,221,0.45)] motion-reduce:animate-none" />}
              <span className={`absolute -top-5 right-0 border px-1.5 font-mono text-[11px] tabular-nums ${over ? "border-red-600 bg-red-50 text-red-700" : "border-neutral-300 bg-white text-neutral-700"}`} title="Utilisation at the busiest test case">
                {Math.round(u.u * 100)}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
