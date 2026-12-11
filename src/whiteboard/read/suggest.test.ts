import { describe, expect, it } from "vitest";
import { canvasToGraph } from "../toGraph";
import type { CanvasElement } from "../types";
import { accept, suggest } from "./suggest";

const comp = (id: string, type: string, extra: object = {}) => ({ id, type: "rectangle", customData: { sdm: { id, type, profile: type === "client" ? "browser" : "generic", params: {} } }, ...extra });
const box = (id: string, label: string, extra: object = {}) => [{ id, type: "rectangle", ...extra }, { id: `${id}_t`, type: "text", containerId: id, text: label }];
const arrow = (id: string, from: string | null, to: string | null, extra: object = {}) => ({ id, type: "arrow", startBinding: from ? { elementId: from } : null, endBinding: to ? { elementId: to } : null, customData: { sdm: { id } }, ...extra });

describe("plain labelled boxes", () => {
  it("suggests a type for a box labelled Redis, and only once accepted is it in the graph", () => {
    const els = [comp("app", "app_server"), ...box("r", "Redis"), arrow("a", "app", "r")] as CanvasElement[];
    expect(canvasToGraph(els).graph.nodes.map((n) => n.id)).toEqual(["app"]);
    const s = suggest(els);
    expect(s).toEqual([expect.objectContaining({ kind: "node", elementId: "r", type: "cache", profile: "redis" })]);
    const g = canvasToGraph(accept(els, s)).graph;
    expect(g.nodes.map((n) => [n.id, n.type])).toEqual([["app", "app_server"], ["r", "cache"]]);
    expect(g.edges.map((e) => [e.from, e.to])).toEqual([["app", "r"]]);
  });

  it("leaves palette components, unlabelled boxes and notes alone", () => {
    const els = [comp("db", "database"), { id: "blank", type: "rectangle" }, { id: "note", type: "text", text: "Redis" }, ...box("x", "Input safety check")] as CanvasElement[];
    expect(suggest(els)).toEqual([]);
  });
});

describe("near-miss arrows", () => {
  const at = (x: number, y: number) => ({ x, y, width: 100, height: 60 });
  it("binds an end that stops within 24 px of exactly one component", () => {
    const els = [comp("app", "app_server", at(0, 0)), comp("db", "database", at(300, 0)), arrow("a", "app", null, { x: 106, y: 30, width: 180, height: 0 })] as CanvasElement[];
    expect(canvasToGraph(els).graph.edges).toEqual([]);
    const s = suggest(els);
    expect(s).toEqual([expect.objectContaining({ kind: "bind", arrowId: "a", end: "end", elementId: "db" })]);
    expect(canvasToGraph(accept(els, s)).graph.edges.map((e) => [e.from, e.to])).toEqual([["app", "db"]]);
  });

  it("asks nothing when the end is far off, or when two components are in reach", () => {
    const far = [comp("app", "app_server", at(0, 0)), comp("db", "database", at(400, 0)), arrow("a", "app", null, { x: 106, y: 30, width: 180, height: 0 })] as CanvasElement[];
    expect(suggest(far)).toEqual([]);
    const two = [comp("app", "app_server", at(0, 0)), comp("db", "database", at(300, 0)), comp("c", "cache", at(300, 70)), arrow("a", "app", null, { x: 106, y: 30, width: 200, height: 35 })] as CanvasElement[];
    expect(suggest(two)).toEqual([]);
  });
});

describe("arrow labels", () => {
  const ops = [{ name: "get_timeline", kind: "read" as const }, { name: "post_tweet", kind: "write" as const }];
  const label = (arrowId: string, text: string) => ({ id: `${arrowId}_t`, type: "text", containerId: arrowId, text });
  const base = [comp("c", "client"), comp("app", "app_server"), comp("cache", "cache"), comp("db", "database"), comp("q", "queue")];

  it("reads 'reads', 'async', '2.' and 'on miss' into the edge", () => {
    const els = [...base, arrow("a1", "app", "cache"), label("a1", "1. reads"), arrow("a2", "app", "db"), label("a2", "2. on miss"), arrow("a3", "app", "q"), label("a3", "publish event")] as CanvasElement[];
    const s = suggest(els, { ops });
    const patch = (id: string) => s.find((x) => x.kind === "edge" && x.arrowId === id) as { patch: object } | undefined;
    expect(patch("a1")!.patch).toEqual({ ops: ["get_timeline"], order: 0 });
    expect(patch("a2")!.patch).toEqual({ order: 1, missOf: "a1" });
    expect(patch("a3")!.patch).toEqual({ async: true });
    const g = canvasToGraph(accept(els, s)).graph;
    expect(g.edges.find((e) => e.id === "a1")!.ops).toEqual(["get_timeline"]);
    expect(g.edges.find((e) => e.id === "a3")!.async).toBe(true);
    expect(g.edges.find((e) => e.id === "a2")!.missOf).toBe("a1");
  });

  it("uses an operation's own name, and says nothing when a label names every operation or none", () => {
    const named = [...base, arrow("a", "app", "db"), label("a", "post_tweet")] as CanvasElement[];
    expect((suggest(named, { ops })[0] as { patch: object }).patch).toEqual({ ops: ["post_tweet"] });
    expect(suggest([...base, arrow("a", "app", "db"), label("a", "reads and writes")] as CanvasElement[], { ops })).toEqual([]);
    expect(suggest([...base, arrow("a", "app", "db"), label("a", "HTTPS")] as CanvasElement[], { ops })).toEqual([]);
  });
});

describe("counts on labels", () => {
  it("reads x3, 3x and '3 shards' by type", async () => {
    const { readCount } = await import("./suggest");
    expect(readCount("App servers x3", "app_server")).toEqual({ param: "instances", n: 3 });
    expect(readCount("Postgres ×2", "database")).toEqual({ param: "replicas", n: 2 });
    expect(readCount("4x workers", "worker")).toEqual({ param: "instances", n: 4 });
    expect(readCount("Orders DB, 8 shards", "database")).toEqual({ param: "shards", n: 8 });
    expect(readCount("Kafka x6", "queue")).toEqual({ param: "partitions", n: 6 });
    expect(readCount("S3 x3", "object_store")).toBeNull();
    expect(readCount("Users in 2 regions", "client")).toBeNull();
    expect(readCount("Web 2.0 app", "app_server")).toBeNull();
  });

  it("sets the param on a component, and on a box it is about to type", () => {
    const els = [comp("app", "app_server"), { id: "app_t", type: "text", containerId: "app", text: "API x3" }, ...box("r", "Redis x2")] as CanvasElement[];
    const g = canvasToGraph(accept(els, suggest(els))).graph;
    expect(g.nodes.find((n) => n.id === "app")!.params).toEqual({ instances: 3 });
    expect(g.nodes.find((n) => n.id === "r")!.params).toEqual({ instances: 2 });
  });
});

describe("reversed and return arrows", () => {
  it("flips a store-to-app arrow when nothing else reaches the store", () => {
    const els = [comp("c", "client"), comp("app", "app_server"), comp("db", "database"), arrow("a1", "c", "app"), arrow("a2", "db", "app")] as CanvasElement[];
    const s = suggest(els);
    expect(s).toEqual([expect.objectContaining({ kind: "flip", arrowId: "a2" })]);
    expect(canvasToGraph(accept(els, s)).graph.edges.map((e) => [e.from, e.to])).toEqual([["c", "app"], ["app", "db"]]);
  });

  it("drops the reply when a call is drawn there and back, and leaves queue to worker alone", () => {
    const els = [comp("app", "app_server"), comp("db", "database"), comp("q", "queue"), comp("w", "worker"), arrow("go", "app", "db"), arrow("back", "db", "app"), arrow("qw", "q", "w"), arrow("aq", "app", "q")] as CanvasElement[];
    const s = suggest(els);
    expect(s).toEqual([expect.objectContaining({ kind: "drop", arrowId: "back" })]);
    expect(canvasToGraph(accept(els, s)).graph.edges.map((e) => e.id).sort()).toEqual(["aq", "go", "qw"]);
  });

  it("keeps a cache that writes through to its database", () => {
    const els = [comp("app", "app_server"), comp("cache", "cache"), comp("db", "database"), arrow("a", "app", "cache"), arrow("b", "cache", "db")] as CanvasElement[];
    expect(suggest(els)).toEqual([]);
  });
});

it("an accepted attach also lists the arrow on the box, so the canvas moves them together", () => {
  const els = [comp("app", "app_server", { x: 0, y: 0, width: 100, height: 60 }), comp("db", "database", { x: 300, y: 0, width: 100, height: 60, boundElements: [{ id: "other", type: "arrow" }] }), arrow("a", "app", null, { x: 106, y: 30, width: 180, height: 0 })] as CanvasElement[];
  const db = accept(els, suggest(els)).find((e) => e.id === "db") as unknown as { boundElements: { id: string }[] };
  expect(db.boundElements.map((b) => b.id)).toEqual(["other", "a"]);
});
