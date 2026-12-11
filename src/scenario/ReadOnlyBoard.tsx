"use client";
import "@excalidraw/excalidraw/index.css";
import "./noUnload"; // before Excalidraw mounts
import { convertToExcalidrawElements, Excalidraw } from "@excalidraw/excalidraw";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DesignGraph } from "@/src/contracts";
import type { DataModel } from "@/src/contracts/scenario";
import { upgradeBoard, type El } from "@/src/whiteboard/outline";
import { graphToElements, modelToElements } from "@/src/whiteboard/palette";
import { refitOnFonts, type FontApi } from "./boardFonts";
import { markSkeletons } from "./compare";

export type ReadOnlySource = { kind: "graph"; graph: DesignGraph; model?: DataModel } | { kind: "elements"; elements: unknown[] };
type Api = FontApi & { scrollToContent: (t?: undefined, o?: object) => void };

// A board nobody can edit: a reference drawn from its graph, or your own submitted scene. `marks` are
// component ids to outline in the compare view.
export default function ReadOnlyBoard({ source, marks }: { source: ReadOnlySource; marks?: string[] }) {
  const elements = useMemo(() => {
    let drawn: readonly unknown[];
    if (source.kind === "elements") drawn = upgradeBoard(source.elements as El[]);
    else {
      const shapes = source.model ? modelToElements(source.graph, source.model, { labels: true }) : graphToElements(source.graph, { labels: true });
      drawn = convertToExcalidrawElements(shapes as never);
    }
    const boxes = markSkeletons(drawn as readonly El[], new Set(marks));
    return boxes.length ? [...drawn, ...convertToExcalidrawElements(boxes as never)] : drawn;
  }, [source, marks]);
  // Opened whole rather than at 100%, which on a phone shows a fragment of the design. The API arrives
  // before Excalidraw has mounted, so the fit waits for an effect.
  const [api, setApi] = useState<Api | null>(null);
  useEffect(() => {
    if (!api) return;
    const id = requestAnimationFrame(() => api.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.9, animate: false }));
    const stop = refitOnFonts(api);
    // A drawer opening under the board takes its height; fit again so no part hides behind it.
    let t = 0;
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      window.clearTimeout(t);
      t = window.setTimeout(() => api.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.9, animate: false }), 120);
    });
    if (box.current) ro?.observe(box.current);
    return () => { cancelAnimationFrame(id); stop(); ro?.disconnect(); window.clearTimeout(t); };
  }, [api]);
  const box = useRef<HTMLDivElement>(null);
  return (
    // A half-width board gets Excalidraw's phone chrome, an empty bar along the bottom when read-only.
    <div ref={box} className="h-full [&_.App-bottom-bar]:hidden!">
    <Excalidraw
      viewModeEnabled
      excalidrawAPI={setApi as never}
      initialData={{ elements: elements as never, scrollToContent: true, appState: { viewBackgroundColor: "transparent" } }}
      UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false, saveAsImage: false } }}
    />
    </div>
  );
}
