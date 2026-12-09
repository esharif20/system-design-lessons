"use client";
import "@excalidraw/excalidraw/index.css";
import { convertToExcalidrawElements, Excalidraw } from "@excalidraw/excalidraw";
import { useMemo } from "react";
import type { DesignGraph } from "@/src/contracts";
import { graphToElements } from "@/src/whiteboard/palette";

export type ReadOnlySource = { kind: "graph"; graph: DesignGraph } | { kind: "elements"; elements: unknown[] };

// A board nobody can edit: a reference drawn from its graph, or your own submitted scene.
export default function ReadOnlyBoard({ source }: { source: ReadOnlySource }) {
  const elements = useMemo(() => {
    if (source.kind === "elements") return source.elements;
    const shapes = graphToElements(source.graph, { labels: true });
    const arrows = source.graph.edges.map((e) => ({ type: "arrow", x: 0, y: 0, start: { id: `el_${e.from}` }, end: { id: `el_${e.to}` }, roughness: 1, strokeColor: "#14181f" }));
    return convertToExcalidrawElements([...shapes, ...arrows] as never);
  }, [source]);
  return (
    <Excalidraw
      viewModeEnabled
      initialData={{ elements: elements as never, scrollToContent: true, appState: { viewBackgroundColor: "transparent" } }}
      UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false, saveAsImage: false } }}
    />
  );
}
