// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { graphHash, type DesignGraph } from "@/src/contracts/graph";
import { canvasToGraph } from "./toGraph";
import { createComponent, graphToElements } from "./palette";

// jsdom has no canvas; Excalidraw probes getContext("2d") at import time.
HTMLCanvasElement.prototype.getContext = (() => ({})) as never;
const { convertToExcalidrawElements, restoreElements, serializeAsJSON } = await import("@excalidraw/excalidraw");

const graph: DesignGraph = {
  version: 1,
  nodes: [
    { id: "c", type: "client", profile: "browser", params: {} },
    { id: "app", type: "app_server", profile: "generic", params: { serviceMs: 40, concurrency: 4 } },
    { id: "cache", type: "cache", profile: "redis", params: { hitRate: 0.9 } },
    { id: "db", type: "database", profile: "postgres", params: {} },
  ],
  edges: [
    { id: "e1", from: "c", to: "app", protocol: "http1_json", fanout: 1, order: 0, async: false },
    { id: "e2", from: "app", to: "cache", protocol: "grpc", fanout: 1, order: 0, async: false },
    { id: "e3", from: "app", to: "db", protocol: "http1_json", fanout: 1, order: 1, async: false, missOf: "e2" },
  ],
};

const toCanvas = (sk: unknown[]) => convertToExcalidrawElements(sk as never) as never[];

describe("whiteboard", () => {
  it("round trips graph -> elements -> graph by hash, through save and reload", () => {
    const els = toCanvas(graphToElements(graph));
    const json = JSON.parse(serializeAsJSON(els, {} as never, {}, "local"));
    const restored = restoreElements(json.elements, null) as never[];
    expect(graphHash(canvasToGraph(els).graph)).toBe(graphHash(graph));
    expect(graphHash(canvasToGraph(restored).graph)).toBe(graphHash(graph));
  });

  it("ignores doodles, unbound arrows and deleted elements, one warning each", () => {
    const els = toCanvas([
      ...graphToElements(graph),
      { type: "ellipse", x: 0, y: 400, width: 30, height: 30 },
      { type: "arrow", x: 0, y: 500, width: 50, height: 0 },
    ]);
    const deleted = { ...(els[0] as object), id: "gone", isDeleted: true } as never;
    const { graph: g, warnings } = canvasToGraph([...els, deleted]);
    expect(graphHash(g)).toBe(graphHash(graph));
    expect(warnings).toHaveLength(2);
  });

  it("infers cache-aside from a node that calls a cache and its store", () => {
    const flat: DesignGraph = {
      ...graph,
      edges: graph.edges.map(({ missOf: _m, ...e }) => ({ ...e, order: 0 })),
    };
    const { graph: g } = canvasToGraph(toCanvas(graphToElements(flat)));
    const store = g.edges.find((e) => e.id === "e3")!;
    expect(store.order).toBe(1);
    expect(store.missOf).toBe("e2");
    expect(g.edges.find((e) => e.id === "e2")!.missOf).toBeUndefined();
  });

  it("does not infer cache-aside when the cache sits in front of the store", () => {
    const chain: DesignGraph = {
      ...graph,
      edges: [graph.edges[0], graph.edges[1], { ...graph.edges[2], from: "cache", order: 0, missOf: undefined }],
    };
    const { graph: g } = canvasToGraph(toCanvas(graphToElements(chain)));
    expect(g.edges.every((e) => e.missOf === undefined)).toBe(true);
  });

  it("createComponent gives a typed shape with a fresh id and default profile", () => {
    const a = createComponent("cache", 10, 20);
    const b = createComponent("cache", 10, 20);
    const sdm = (a.customData as { sdm: { id: string; profile: string } }).sdm;
    expect(sdm.profile).toBe("generic");
    expect(sdm.id).not.toBe((b.customData as { sdm: { id: string } }).sdm.id);
    const { graph: g } = canvasToGraph(toCanvas([a]));
    expect(g.nodes).toHaveLength(1);
  });
});
