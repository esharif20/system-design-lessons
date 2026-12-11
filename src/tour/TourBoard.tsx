"use client";
// The tour's board: the real Excalidraw board and the real "What I understood" layer, over a design
// that is already drawn. The camera is ours rather than Excalidraw's, so the layer's boxes and the
// spotlight land on the same pixels as the shapes they point at. Nobody edits it.
import "@excalidraw/excalidraw/index.css";
import "@/src/scenario/noUnload"; // before Excalidraw mounts
import { convertToExcalidrawElements, Excalidraw } from "@excalidraw/excalidraw";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DesignGraph } from "@/src/contracts";
import { geoOf, ReadBackLayer } from "@/src/scenario/WhiteboardReadBack";
import { graphToElements } from "@/src/whiteboard/palette";
import { readBack } from "@/src/whiteboard/read/readBack";
import type { Op } from "@/src/whiteboard/read/suggest";
import type { CanvasElement } from "@/src/whiteboard/types";

type Size = { w: number; h: number };
type Api = { updateScene: (s: object) => void };

export type TourBoardProps = { graph: DesignGraph; ops: readonly Op[]; showReadBack: boolean; highlight?: string; reduced: boolean };

// Centre the drawing in the stage with a margin, never past 100%.
export function fit(geo: readonly { x: number; y: number; w: number; h: number }[], { w, h }: Size) {
  if (!geo.length || !w || !h) return { scrollX: 0, scrollY: 0, zoom: 1 };
  const x0 = Math.min(...geo.map((g) => g.x));
  const y0 = Math.min(...geo.map((g) => g.y));
  const x1 = Math.max(...geo.map((g) => g.x + g.w));
  const y1 = Math.max(...geo.map((g) => g.y + g.h));
  // Room under the boxes for the read-back chips, and a margin all round.
  const zoom = Math.min(1, (w * 0.92) / (x1 - x0), (h * 0.74) / (y1 - y0));
  return { zoom, scrollX: w / (2 * zoom) - (x0 + x1) / 2, scrollY: h / (2 * zoom) - (y0 + y1) / 2 - 12 / zoom };
}

export default function TourBoard({ graph, ops, showReadBack, highlight, reduced }: TourBoardProps) {
  const elements = useMemo(() => convertToExcalidrawElements(graphToElements(graph, { labels: true }) as never), [graph]);
  const geo = useMemo(() => geoOf(elements as never), [elements]);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  const [api, setApi] = useState<Api | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  const view = useMemo(() => fit(geo, size), [geo, size]);
  useEffect(() => {
    api?.updateScene({ appState: { scrollX: view.scrollX, scrollY: view.scrollY, zoom: { value: view.zoom } } });
  }, [api, view]);

  // Box chips only: the arrows here are too short for their chips not to collide, and the request
  // paths are listed beside the board in the caption card instead of over it.
  const marks = useMemo(() => readBack(elements as unknown as CanvasElement[], graph, ops).filter((m) => m.kind !== "edge"), [elements, graph, ops]);
  // Excalidraw gives converted shapes fresh ids, so the box is found by the component id it carries.
  const targetId = highlight ? (elements as readonly { id: string; type: string; customData?: { sdm?: { id?: string } } }[]).find((e) => e.type !== "arrow" && e.customData?.sdm?.id === highlight)?.id : undefined;
  const target = targetId ? geo.find((g) => g.id === targetId) : undefined;
  const px = (x: number) => (x + view.scrollX) * view.zoom;
  const py = (y: number) => (y + view.scrollY) * view.zoom;

  return (
    <div ref={box} className="tour-board" role="img" aria-label={`The design: ${graph.nodes.map((n) => n.label ?? n.id).join(", then ")}`}>
      {size.w > 0 && (
        <div className="tour-canvas">
          <Excalidraw
            viewModeEnabled
            excalidrawAPI={setApi as never}
            initialData={{ elements: elements as never, appState: { viewBackgroundColor: "transparent", scrollX: view.scrollX, scrollY: view.scrollY, zoom: { value: view.zoom } as never } }}
            UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false, saveAsImage: false } }}
          />
        </div>
      )}
      {target && (
        // A cut-out: the shadow dims everything but the box the caption is about.
        <div
          data-spotlight={highlight}
          className="tour-spot"
          data-still={reduced || undefined}
          style={{ left: px(target.x) - 8, top: py(target.y) - 8, width: target.w * view.zoom + 16, height: target.h * view.zoom + 16 }}
        />
      )}
      {showReadBack && size.w > 0 && view.zoom >= 0.5 && (
        <div className="tour-layer">
          <ReadBackLayer readBack={{ marks, cards: [], paths: [] }} geo={geo} view={view} />
        </div>
      )}
    </div>
  );
}
