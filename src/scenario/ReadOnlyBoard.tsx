"use client";
import "@excalidraw/excalidraw/index.css";
import "./noUnload"; // before Excalidraw mounts
import { convertToExcalidrawElements, Excalidraw } from "@excalidraw/excalidraw";
import { useEffect, useMemo, useState } from "react";
import type { DesignGraph } from "@/src/contracts";
import type { DataModel } from "@/src/contracts/scenario";
import { upgradeBoard, type El } from "@/src/whiteboard/outline";
import { graphToElements, modelToElements } from "@/src/whiteboard/palette";

export type ReadOnlySource = { kind: "graph"; graph: DesignGraph; model?: DataModel } | { kind: "elements"; elements: unknown[] };

// A board nobody can edit: a reference drawn from its graph, or your own submitted scene.
export default function ReadOnlyBoard({ source }: { source: ReadOnlySource }) {
  const elements = useMemo(() => {
    if (source.kind === "elements") return upgradeBoard(source.elements as El[]);
    const shapes = source.model ? modelToElements(source.graph, source.model, { labels: true }) : graphToElements(source.graph, { labels: true });
    return convertToExcalidrawElements(shapes as never);
  }, [source]);
  // Opened whole rather than at 100%, which on a phone shows a fragment of the design. The API arrives
  // before Excalidraw has mounted, so the fit waits for an effect.
  const [api, setApi] = useState<{ scrollToContent: (t?: undefined, o?: object) => void } | null>(null);
  useEffect(() => {
    if (!api) return;
    const id = requestAnimationFrame(() => api.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.9, animate: false }));
    return () => cancelAnimationFrame(id);
  }, [api]);
  return (
    <Excalidraw
      viewModeEnabled
      excalidrawAPI={setApi}
      initialData={{ elements: elements as never, scrollToContent: true, appState: { viewBackgroundColor: "transparent" } }}
      UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false, saveAsImage: false } }}
    />
  );
}
