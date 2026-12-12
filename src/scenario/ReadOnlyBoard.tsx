"use client";
import "@excalidraw/excalidraw/index.css";
import "./noUnload"; // before Excalidraw mounts
import { convertToExcalidrawElements, Excalidraw } from "@excalidraw/excalidraw";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DesignGraph } from "@/src/contracts";
import type { DataModel } from "@/src/contracts/scenario";
import { boxOf, isOutline, upgradeBoard, type El } from "@/src/whiteboard/outline";
import { graphToElements, modelToElements } from "@/src/whiteboard/palette";
import { refitOnFonts, type FontApi } from "./boardFonts";
import { markSkeletons } from "./compare";
import { openingView } from "./openingView";
import { ReferenceNotes, type BoardView, type Explain } from "./ReferenceNotes";

export type ReadOnlySource = { kind: "graph"; graph: DesignGraph; model?: DataModel } | { kind: "elements"; elements: unknown[] };
type Api = FontApi & { scrollToContent: (t?: undefined, o?: object) => void; getAppState: () => { width: number; height: number } };
type App = { scrollX: number; scrollY: number; zoom: { value: number }; width: number; height: number };

// A board nobody can edit: a reference drawn from its graph, or your own submitted scene. `marks` are
// component ids to outline in the compare view. `minZoom`: the design never opens smaller than this; a
// bigger one starts at its top left and pans. `explain` labels the arrows and the review's boxes.
export default function ReadOnlyBoard({ source, marks, minZoom, explain }: { source: ReadOnlySource; marks?: string[]; minZoom?: number; explain?: Explain }) {
  const review = explain?.review;
  const elements = useMemo(() => {
    let drawn: readonly unknown[];
    if (source.kind === "elements") drawn = upgradeBoard(source.elements as El[]);
    else {
      const shapes = source.model ? modelToElements(source.graph, source.model, { labels: true }) : graphToElements(source.graph, { labels: true });
      drawn = convertToExcalidrawElements(shapes as never);
    }
    const boxes = markSkeletons(drawn as readonly El[], new Set(marks), new Set(Object.keys(review ?? {})));
    return boxes.length ? [...drawn, ...convertToExcalidrawElements(boxes as never)] : drawn;
  }, [source, marks, review]);
  const outlined = useMemo(() => new Set(marks), [marks]);
  const [view, setView] = useState<BoardView | null>(null);
  // Opened whole rather than at 100%, which on a phone shows a fragment of the design. The API arrives
  // before Excalidraw has mounted, so the fit waits for an effect.
  const [api, setApi] = useState<Api | null>(null);
  useEffect(() => {
    if (!api) return;
    const fit = () => {
      if (!minZoom) return api.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.9, animate: false });
      const { width, height } = api.getAppState();
      if (!width || !height) return; // behind another tab
      const els = elements as readonly El[];
      const { zoom, scrollX, scrollY } = openingView(boxOf(els), els.filter(isOutline).map((e) => boxOf([e])), width, height, minZoom);
      api.updateScene({ appState: { zoom: { value: zoom }, scrollX, scrollY } } as never);
    };
    const id = requestAnimationFrame(fit);
    const stop = refitOnFonts(api);
    // A drawer opening under the board takes its height; fit again so no part hides behind it.
    let t = 0;
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      window.clearTimeout(t);
      t = window.setTimeout(fit, 120);
    });
    if (box.current) ro?.observe(box.current);
    return () => { cancelAnimationFrame(id); stop(); ro?.disconnect(); window.clearTimeout(t); };
  }, [api, elements, minZoom]);
  const box = useRef<HTMLDivElement>(null);
  return (
    // A half-width board gets Excalidraw's phone chrome, an empty bar along the bottom when read-only.
    // Its menu and help button have nothing for a board nobody can edit.
    <div ref={box} className="relative h-full [&_.App-bottom-bar]:hidden! [&_.main-menu-trigger]:hidden! [&_.help-icon]:hidden!">
    <Excalidraw
      viewModeEnabled
      onChange={explain ? ((_: unknown, a: App) => setView((v) => (v && v.scrollX === a.scrollX && v.scrollY === a.scrollY && v.zoom === a.zoom.value && v.width === a.width && v.height === a.height ? v : { scrollX: a.scrollX, scrollY: a.scrollY, zoom: a.zoom.value, width: a.width, height: a.height }))) as never : undefined}
      excalidrawAPI={setApi as never}
      initialData={{ elements: elements as never, scrollToContent: true, appState: { viewBackgroundColor: "transparent" } }}
      UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false, saveAsImage: false } }}
    />
    {explain && view && source.kind === "graph" && <ReferenceNotes graph={source.graph} elements={elements as readonly El[]} outlined={outlined} explain={explain} view={view} onShow={(x, y) => api?.updateScene({ appState: { scrollX: view.width / 2 / view.zoom - x, scrollY: view.height / 2 / view.zoom - y } } as never)} />}
    </div>
  );
}
