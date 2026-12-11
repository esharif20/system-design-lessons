import { describe, expect, it } from "vitest";
import { canvasToGraph } from "@/src/whiteboard/toGraph";
import { graphToElements } from "@/src/whiteboard/palette";
import type { CanvasElement } from "@/src/whiteboard/types";
import { leftOut, leftOutLine } from "./leftOut";

const design = {
  version: 1 as const,
  nodes: [
    { id: "c", type: "client" as const, profile: "browser", params: {} },
    { id: "db", type: "database" as const, profile: "generic", params: {} },
  ],
  edges: [{ id: "e", from: "c", to: "db", protocol: "http1_json" as const, fanout: 1, order: 0, async: false }],
};

// graphToElements makes Excalidraw skeletons (arrow start/end by id); the canvas binds them.
const drawn = () =>
  (graphToElements(design, { labels: true }) as unknown as (CanvasElement & { start?: { id: string }; end?: { id: string } })[]).map(({ start, end, ...e }) =>
    e.type === "arrow" ? { ...e, startBinding: start ? { elementId: start.id } : null, endBinding: end ? { elementId: end.id } : null } : e,
  ) as CanvasElement[];

describe("leftOut", () => {
  it("finds nothing on a board drawn from the palette", () => {
    const els = drawn();
    expect(canvasToGraph(els).warnings).toEqual([]);
    expect(leftOut(els)).toEqual([]);
  });

  it("names a plain box labelled Redis and an unbound arrow, by element id, as the converter ignores them", () => {
    const els = [
      ...drawn(),
      { id: "box", type: "rectangle" },
      { id: "box-t", type: "text", containerId: "box", text: "Redis" },
      { id: "loose", type: "arrow", startBinding: { elementId: "box" }, endBinding: null },
      { id: "gone", type: "rectangle", isDeleted: true },
    ] as CanvasElement[];
    const out = leftOut(els);
    expect(out.map((x) => x.elementId)).toEqual(["box", "loose"]);
    expect(out[0].label).toBe('box "Redis"');
    expect(out.length).toBe(canvasToGraph(els).warnings.length);
    expect(leftOutLine(2)).toBe("2 drawn things are not in this run");
    expect(leftOutLine(1)).toBe("1 drawn thing is not in this run");
  });
});
