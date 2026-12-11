import { outlineId } from "./outline";
// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { graphHash, type DesignGraph } from "@/src/contracts/graph";
import { canvasToGraph } from "./toGraph";
import { createComponent, graphToElements } from "./palette";
import { createComponentGroup, DEFAULT_PROFILE, mainId, SIZE } from "./kit";
import { COMPONENT_TYPES } from "@/src/contracts/components";

import "./testEnv";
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
    expect(sdm.profile).toBe("redis"); // a real profile, so cost is never 0
    expect(sdm.id).not.toBe((b.customData as { sdm: { id: string } }).sdm.id);
    const { graph: g } = canvasToGraph(toCanvas([a]));
    expect(g.nodes).toHaveLength(1);
  });

  it.each(COMPONENT_TYPES)("kit shape %s is one component with a real profile, marks skipped, arrows bound to the outline", (type) => {
    const group = createComponentGroup(type, 0, 0, "n1");
    expect(group.find((g) => g.id === mainId("n1"))).toBeTruthy();
    expect(new Set(group.map((g) => (g.groupIds as string[])[0])).size).toBe(1); // moves and deletes as one
    const target = createComponentGroup("app_server", 400, 0, "n2");
    const els = toCanvas([...group, ...target, { type: "arrow", id: "ar", x: 200, y: 40, width: 150, height: 0, start: { id: mainId("n1") }, end: { id: mainId("n2") } }]);
    const { graph: g, warnings } = canvasToGraph(els);
    expect(warnings).toEqual([]); // marks are not doodles
    expect(g.nodes.map((n) => n.type).sort()).toEqual([type, "app_server"].sort());
    expect(g.nodes.find((n) => n.id === "n1")!.profile).toBe(DEFAULT_PROFILE[type]);
    expect(g.edges).toHaveLength(1);
    expect(g.edges[0]).toMatchObject({ from: "n1", to: "n2" });
  });

  it("only the outline can take an arrow: no mark is bindable", () => {
    for (const type of COMPONENT_TYPES) {
      const marks = createComponentGroup(type, 0, 0, "n").filter((g) => g.id !== mainId("n") && g.id !== outlineId("n"));
      expect(marks.every((m) => m.type === "line")).toBe(true);
    }
  });

  it("every outline has a fill Excalidraw hit-tests, so an arrow can land anywhere on it", () => {
    for (const type of COMPONENT_TYPES) {
      const o = createComponentGroup(type, 0, 0, "n").find((g) => g.id === mainId("n"))!;
      expect(["transparent", "#fff0", "#ffffff00"]).not.toContain(o.backgroundColor);
    }
  });

  it("every label is drawn in ink, even on an invisible outline", () => {
    for (const type of COMPONENT_TYPES) {
      const els = toCanvas(createComponentGroup(type, 0, 0, "n")) as { id: string; type: string; strokeColor: string; containerId?: string; customData?: { sdm?: unknown } }[];
      const outline = els.find((e) => e.customData?.sdm)!;
      const text = els.find((e) => e.type === "text" && e.containerId === outline.id);
      expect(text, type).toBeTruthy();
      expect(["transparent", "#ffffff00"], type).not.toContain(text!.strokeColor);
    }
  });

  // GH-55: Excalidraw resizes a line by scaling its points against its stored box, so a box left at
  // the converter's default (100 wide, 0 high) flattened the rate limiter's funnel into a bar.
  it("every mark's box is the box of its points, so resizing a group keeps its shape", () => {
    for (const type of COMPONENT_TYPES) {
      const els = toCanvas(createComponentGroup(type, 0, 0, "n")) as { type: string; width: number; height: number; points?: [number, number][] }[];
      for (const l of els.filter((e) => e.type === "line")) {
        const xs = l.points!.map((p) => p[0]);
        const ys = l.points!.map((p) => p[1]);
        expect(l.width, type).toBeCloseTo(Math.max(...xs) - Math.min(...xs), 1);
        expect(l.height, type).toBeCloseTo(Math.max(...ys) - Math.min(...ys), 1);
      }
    }
  });

  it("a fresh group is exactly its kit size, as a saved and reloaded one is", () => {
    for (const type of COMPONENT_TYPES) {
      type El = { type: string; x: number; y: number; width: number; height: number; points?: [number, number][] };
      const shapes = (toCanvas(createComponentGroup(type, 0, 0, "n")) as El[]).filter((e) => e.type !== "text");
      // A line's x and y are where its points start, not its left and top edge.
      const left = (e: El) => e.x + Math.min(0, ...(e.points ?? []).map((p) => p[0]));
      const top = (e: El) => e.y + Math.min(0, ...(e.points ?? []).map((p) => p[1]));
      const box = (es: El[]) => [Math.max(...es.map((e) => left(e) + e.width)) - Math.min(...es.map(left)), Math.max(...es.map((e) => top(e) + e.height)) - Math.min(...es.map(top))].map(Math.round);
      expect(box(shapes), type).toEqual(box(restoreElements(JSON.parse(JSON.stringify(shapes)), null) as never));
      // Curves are drawn as polygons, which fall a pixel or two short of the true curve.
      expect(Math.abs(box(shapes)[0] - SIZE[type].w), type).toBeLessThanOrEqual(2);
      expect(Math.abs(box(shapes)[1] - SIZE[type].h), type).toBeLessThanOrEqual(2);
    }
  });

  it("a kit board survives save and reload", () => {
    const els = toCanvas(COMPONENT_TYPES.flatMap((t, i) => createComponentGroup(t, i * 220, 0, `n${i}`)));
    const json = JSON.parse(serializeAsJSON(els, {} as never, {}, "local"));
    const back = canvasToGraph(restoreElements(json.elements, null) as never[]);
    expect(back.graph.nodes).toHaveLength(COMPONENT_TYPES.length);
    expect(back.warnings).toEqual([]);
  });
});

describe("a pasted copy of a component (research, 11 Dec 2026)", () => {
  it("becomes its own node once copies get their own ids", async () => {
    const { reidCopies } = await import("./toGraph");
    const els = toCanvas(graphToElements(graph)) as { id: string; customData?: { sdm?: { id: string } } }[];
    const app = els.find((e) => e.customData?.sdm?.id === "app")!;
    const copy = { ...app, id: "pasted123456", customData: { ...app.customData } } as never;
    const before = canvasToGraph([...els, copy] as never);
    expect(before.graph.nodes.filter((n) => n.type === "app_server")).toHaveLength(1);
    const after = canvasToGraph(reidCopies([...els, copy] as never) as never);
    expect(after.graph.nodes.filter((n) => n.type === "app_server").map((n) => n.id)).toEqual(["app", "app_pasted"]);
    expect(reidCopies(els as never)).toBe(els);
  });
});
