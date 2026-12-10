"use client";
import "@excalidraw/excalidraw/index.css";
import "./noUnload"; // before Excalidraw mounts
import { convertToExcalidrawElements, Excalidraw } from "@excalidraw/excalidraw";
import { useMemo } from "react";
import type { DesignGraph } from "@/src/contracts";
import type { DataModel } from "@/src/contracts/scenario";
import { graphToElements, modelToElements } from "@/src/whiteboard/palette";

export type ReadOnlySource = { kind: "graph"; graph: DesignGraph; model?: DataModel } | { kind: "elements"; elements: unknown[] };

// A board nobody can edit: a reference drawn from its graph, or your own submitted scene.
export default function ReadOnlyBoard({ source }: { source: ReadOnlySource }) {
  const elements = useMemo(() => {
    if (source.kind === "elements") return source.elements;
    const shapes = source.model ? modelToElements(source.graph, source.model, { labels: true }) : graphToElements(source.graph, { labels: true });
    return convertToExcalidrawElements(shapes as never);
  }, [source]);
  return (
    <Excalidraw
      viewModeEnabled
      initialData={{ elements: elements as never, scrollToContent: true, appState: { viewBackgroundColor: "transparent" } }}
      UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false, saveAsImage: false } }}
    />
  );
}
