"use client";
// Excalidraw, client only. Loaded through WhiteboardLoader (next/dynamic, ssr: false) so it never
// reaches the server or the other pages.
import "./noUnload"; // before Excalidraw mounts
import "@excalidraw/excalidraw/index.css";
import { convertToExcalidrawElements, Excalidraw, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentType } from "@/src/contracts/components";
import type { DesignGraph } from "@/src/contracts/graph";
import type { Domain } from "@/src/contracts/scenario";
import { createComponentGroup } from "@/src/whiteboard/palette";
import { SIZE } from "@/src/whiteboard/kit";
import { boardToGraph, pickSpawn, resolveEntitySelection, resolveSelection, sdmOf, type BoardElement, type Selected } from "./board";
import { starterCards } from "./cards";
import { DRAG_TYPE } from "./Palette";

export type BoardHandle = {
  add: (t: ComponentType, at?: { clientX: number; clientY: number }) => void;
  patch: (elementId: string, fn: (e: BoardElement) => BoardElement) => void;
  focus: (elementId: string) => void;
  overview: () => void;
};
export type Selection = Selected;
export type EntitySelection = ReturnType<typeof resolveEntitySelection>;
type View = { scrollX: number; scrollY: number; zoom: number };

export type WhiteboardProps = {
  initial: unknown[];
  utilisation: Record<string, { u: number; bottleneck: boolean }>; // by node id
  bottleneckGlow: boolean;
  pins?: Record<string, string>; // critique text by node id, shown beside that component
  onGraph: (graph: DesignGraph, warnings: string[], elements: readonly BoardElement[]) => void;
  onSelect: (s: Selection) => void;
  onDrill: (sdmId: string) => void; // only ever from an explicit action: Enter or the Notes button
  domain?: Domain; // data-model scenarios: a fresh board starts with a card for each entity
  onEntity?: (e: EntitySelection) => void;
  onHandle: (h: BoardHandle) => void;
  reducedMotion: boolean;
  locked?: boolean; // after submit the design is fixed
};

export default function Whiteboard({ initial, utilisation, bottleneckGlow, pins = {}, onGraph, onSelect, onDrill, onHandle, reducedMotion, locked, domain, onEntity }: WhiteboardProps) {
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ scrollX: 0, scrollY: 0, zoom: 1 });
  const [boxes, setBoxes] = useState<{ sdmId: string; x: number; y: number; w: number; h: number }[]>([]);
  const selected = useRef<Selection>(null);
  const [chosen, setChosen] = useState<string | null>(null); // the one selected component
  const card = useRef<string | null>(null);
  // Excalidraw's style panel covers the board, so it stays closed until the person asks for it.
  const [styleOpen, setStyleOpen] = useState(false);

  const refresh = useCallback(
    (els: readonly BoardElement[], app: { scrollX: number; scrollY: number; zoom: { value: number }; selectedElementIds: Record<string, boolean> }) => {
      setView((v) => (v.scrollX === app.scrollX && v.scrollY === app.scrollY && v.zoom === app.zoom.value ? v : { scrollX: app.scrollX, scrollY: app.scrollY, zoom: app.zoom.value }));
      const shapes = els.filter((e) => !e.isDeleted && e.type !== "arrow" && sdmOf(e).type);
      const next = shapes.map((e) => ({ sdmId: String(sdmOf(e).id), x: e.x ?? 0, y: e.y ?? 0, w: e.width ?? 0, h: e.height ?? 0 }));
      // Excalidraw fires onChange on every update, so only set state when something moved.
      setBoxes((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      const ids = Object.keys(app.selectedElementIds).filter((k) => app.selectedElementIds[k]);
      const sel: Selection = resolveSelection(els, ids);
      if (sel?.elementId !== selected.current?.elementId) {
        selected.current = sel;
        setChosen(sel?.kind === "node" ? sel.sdmId : null);
        onSelect(sel);
      }
      const entity = resolveEntitySelection(els, ids);
      if ((entity?.elementId ?? null) !== card.current) {
        card.current = entity?.elementId ?? null;
        onEntity?.(entity);
      }
    },
    [onSelect, onEntity],
  );

  const handle = useCallback((): BoardHandle => {
    const api = () => apiRef.current!;
    const els = () => api().getSceneElements() as unknown as BoardElement[];
    return {
      add(t, at) {
        const size = SIZE[t];
        const app = api().getAppState();
        let { x, y } = { x: 0, y: 0 };
        if (at) {
          const rect = wrap.current!.getBoundingClientRect();
          const p = viewportCoordsToSceneCoords({ clientX: at.clientX, clientY: at.clientY }, { ...app, offsetLeft: rect.left, offsetTop: rect.top } as never);
          x = p.x - size.w / 2;
          y = p.y - size.h / 2;
        } else {
          const boxes = (els().filter((e) => !e.isDeleted && e.type !== "arrow" && !e.containerId) as BoardElement[]).map((e) => ({ x: e.x ?? 0, y: e.y ?? 0, w: e.width ?? 0, h: e.height ?? 0 }));
          ({ x, y } = pickSpawn({ scrollX: app.scrollX, scrollY: app.scrollY, zoom: app.zoom.value, width: app.width, height: app.height }, boxes, size));
        }
        const sk = createComponentGroup(t, x, y);
        const made = convertToExcalidrawElements(sk as never);
        api().updateScene({ elements: [...api().getSceneElements(), ...made] });
        // A shape that landed below the visible board is brought into view, never left off screen.
        if (!at && y + size.h > (app.height - 72) / app.zoom.value - app.scrollY) {
          api().scrollToContent(made, { fitToViewport: false, animate: !reducedMotion, duration: 300 });
        }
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

  const initialData = useMemo(() => {
    const elements = initial.length || !domain ? initial : convertToExcalidrawElements(starterCards(domain, window.innerWidth) as never);
    return { elements: elements as never, appState: { currentItemRoughness: 1, currentItemFontFamily: 1, viewBackgroundColor: "transparent" } };
  }, [initial, domain]);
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
      className={`relative h-full w-full ${styleOpen ? "" : "sdm-style-closed"}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        const t = e.dataTransfer.getData(DRAG_TYPE) as ComponentType;
        if (t) {
          e.preventDefault();
          handle().add(t, { clientX: e.clientX, clientY: e.clientY });
        }
      }}
      // Enter opens the selected component's notes. Taken in the capture phase, before Excalidraw
      // uses it to edit the label. Zooming, pinching and double-clicking never open anything.
      onKeyDownCapture={(e) => {
        if (e.key !== "Enter" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || selected.current?.kind !== "node") return;
        if ((e.target as HTMLElement).closest("input, textarea, select, button, [contenteditable=true]")) return;
        e.preventDefault();
        e.stopPropagation();
        onDrill(selected.current.sdmId);
      }}
    >
      <Excalidraw
        excalidrawAPI={onApi}
        viewModeEnabled={locked}
        initialData={initialData}
        UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false } }}
        onChange={onChange as never}
      />
      <style>{".sdm-style-closed .App-menu__left{display:none}"}</style>
      {!locked && (
        <button type="button" aria-pressed={styleOpen} onClick={() => setStyleOpen((o) => !o)} className="absolute bottom-3 start-[236px] z-10 hidden min-h-9 rounded-lg border border-neutral-200 bg-white px-3 text-[13px] font-medium shadow-sm active:scale-[0.97] sm:block">
          {styleOpen ? "Hide style" : "Style"}
        </button>
      )}
      {/* Utilisation badges follow their component as the camera moves. */}
      <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden={false}>
        {boxes.filter((b) => pins[b.sdmId]).map((b) => (
          <div key={`pin-${b.sdmId}`} style={{ left: (b.x + b.w + view.scrollX) * view.zoom + 8, top: (b.y + view.scrollY) * view.zoom }} className="pointer-events-auto absolute w-52 border border-[#9a6700] bg-[#fffaf0] p-2 text-xs leading-snug text-neutral-800 shadow-sm">
            {pins[b.sdmId]}
          </div>
        ))}
        {!locked && boxes.filter((b) => b.sdmId === chosen).map((b) => (
          <button key={`notes-${b.sdmId}`} type="button" onClick={() => onDrill(b.sdmId)} style={{ left: (b.x + b.w / 2 + view.scrollX) * view.zoom, top: (b.y + b.h + view.scrollY) * view.zoom + 12 }} className="pointer-events-auto absolute min-h-9 -translate-x-1/2 whitespace-nowrap rounded-lg border border-accent bg-paper px-3 text-[13px] font-medium text-accent shadow-sm active:scale-[0.97]">
            Open notes
          </button>
        ))}
        {boxes.map((b) => {
          const u = utilisation[b.sdmId];
          if (!u || u.u <= 0) return null; // an idle component has no load to show
          const left = (b.x + view.scrollX) * view.zoom;
          const top = (b.y + view.scrollY) * view.zoom;
          const over = u.u > 1;
          const hot = u.u >= 0.85;
          const red = over || (bottleneckGlow && u.bottleneck);
          const tone = red ? "#c2410c" : hot ? "#9a6700" : "#004add";
          return (
            <div key={b.sdmId} style={{ left, top, width: b.w * view.zoom, height: b.h * view.zoom }} className="absolute">
              {bottleneckGlow && u.bottleneck && <div className="absolute -inset-2 rounded-2xl border-2 border-[#c2410c] bg-[#c2410c]/5 motion-safe:animate-pulse" />}
              {/* A pill with a small gauge sits on the bottom edge: readable at a glance, not a corner box. */}
              <span
                className="absolute right-0 top-0 flex -translate-y-[calc(100%+6px)] items-center gap-1.5 whitespace-nowrap rounded-full border bg-white px-2 py-0.5 text-xs font-medium tabular-nums"
                style={{ borderColor: tone, color: tone }}
                title="Utilisation at the busiest test case"
              >
                <span className="h-1.5 w-8 shrink-0 overflow-hidden rounded-full bg-neutral-200" aria-hidden>
                  <span className="block h-full rounded-full" style={{ width: `${Math.min(100, u.u * 100)}%`, background: tone }} />
                </span>
                {red && <span aria-hidden>⚠</span>}
                {Math.round(u.u * 100)}%<span className="sr-only"> busy{red ? ", over capacity" : ""}</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
