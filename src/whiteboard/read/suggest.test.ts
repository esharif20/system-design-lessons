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

// GH-98: what real drawings showed the reader missing.
describe("reading real drawings (GH-98)", () => {
  const at = (x: number, y: number) => ({ x, y, width: 100, height: 60 });
  const ops = [{ name: "view_page", kind: "read" as const }, { name: "seat_map", kind: "read" as const }, { name: "hold_seat", kind: "write" as const }];

  it("names operations in the learner's words", async () => {
    const { opsNamed } = await import("./suggest");
    const names = (label: string) => opsNamed(label.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean), ops).map((o) => o.name);
    expect(names("page")).toEqual(["view_page"]);
    expect(names("seat map")).toEqual(["seat_map"]);
    expect(names("hold")).toEqual(["hold_seat"]);
    expect(names("page, seat map")).toEqual(["view_page", "seat_map"]);
    expect(names("seat")).toEqual([]); // two operations share the word
    expect(names("origin")).toEqual([]);
  });

  it("reads a box nothing calls as the client, and an unknown name on the path as a service", () => {
    const els = [...box("app", "app", at(0, 0)), ...box("rides", "rides", at(200, 0)), comp("db", "database", at(400, 0)), arrow("a1", "app", "rides"), arrow("a2", "rides", "db")] as CanvasElement[];
    const s = suggest(els).filter((x) => x.kind === "node");
    expect(s).toEqual([expect.objectContaining({ elementId: "app", type: "client" }), expect.objectContaining({ elementId: "rides", type: "app_server" })]);
  });

  it("keeps 'app' a service when the board already has a client", () => {
    const els = [...box("u", "Users", at(0, 0)), ...box("app", "app", at(200, 0)), arrow("a1", "app", "u")] as CanvasElement[];
    expect(suggest(els).find((x) => x.kind === "node" && x.elementId === "app")).toMatchObject({ type: "app_server" });
  });

  it("reads copies of a box as instances of one component, and moves their arrows to it", () => {
    const els = [comp("q", "queue", at(0, 0)), ...box("m1", "matcher", at(200, 0)), ...box("m2", "matcher", at(210, 10)), ...box("m3", "matcher", at(220, 20)), arrow("a", "q", "m1"), arrow("b", "m3", "q")] as CanvasElement[];
    const s = suggest(els);
    const p = s.find((x) => x.kind === "params")!;
    expect(p).toMatchObject({ elementId: "m1", params: { instances: 3 } });
    expect([...(p as { copies: string[] }).copies].sort()).toEqual(["m2", "m3"]);
    expect(s.filter((x) => x.kind === "node").map((x) => (x as { elementId: string }).elementId)).toEqual(["m1"]);
    const g = canvasToGraph(accept(els, s)).graph;
    expect(g.nodes.find((n) => n.id === "m1")?.params).toEqual({ instances: 3 });
    expect(g.edges.map((e) => [e.from, e.to])).toEqual([["q", "m1"], ["m1", "q"]]);
  });

  it("binds an end up to 64 px away only when one box is clearly nearest", () => {
    const near = [comp("app", "app_server", at(0, 0)), comp("db", "database", at(300, 0)), arrow("a", "app", null, { x: 106, y: 30, width: 150, height: 0 })] as CanvasElement[];
    expect(suggest(near)).toEqual([expect.objectContaining({ kind: "bind", elementId: "db" })]); // 44 px short
    const unclear = [comp("app", "app_server", at(0, 0)), comp("db", "database", at(300, 0)), comp("c", "cache", at(300, 110)), arrow("a", "app", null, { x: 106, y: 30, width: 150, height: 45 })] as CanvasElement[];
    expect(suggest(unclear)).toEqual([]);
  });

  it("offers to leave out a reply drawn between two services, by its label", () => {
    const els = [comp("lb", "load_balancer"), comp("api", "app_server"), arrow("c", "lb", "api"), { ...arrow("r", "api", "lb"), id: "r" }, { id: "r_t", type: "text", containerId: "r", text: "200" }] as CanvasElement[];
    expect(suggest(els)).toEqual([expect.objectContaining({ kind: "drop", arrowId: "r" })]);
    expect(canvasToGraph(accept(els, suggest(els))).graph.edges.map((e) => e.id)).toEqual(["c"]);
  });

  it("reads a line between two components as a call, into the store", () => {
    const els = [comp("w", "worker", at(0, 0)), comp("db", "database", at(300, 0)), { id: "l", type: "line", x: 350, y: 30, points: [[0, 0], [-245, 0]] }] as CanvasElement[];
    const s = suggest(els);
    expect(s).toEqual([expect.objectContaining({ kind: "line", arrowId: "l", from: "w", to: "db" })]);
    const out = accept(els, s);
    const l = out.find((e) => e.id === "l") as CanvasElement & { x: number; points: number[][] };
    expect(l.type).toBe("arrow");
    expect([l.x + l.points[0][0], l.x + l.points[1][0]]).toEqual([105, 350]); // drawn the other way, now runs from the worker
    expect(canvasToGraph(out).graph.edges.map((e) => [e.from, e.to])).toEqual([["w", "db"]]);
  });

  it("a miss path runs after the cache call and carries what the cache call carries", () => {
    const els = [comp("app", "app_server"), comp("c", "cache"), comp("db", "database"), { ...arrow("ac", "app", "c"), customData: { sdm: { id: "ac", ops: ["view_page"] } } }, arrow("ad", "app", "db"), { id: "ad_t", type: "text", containerId: "ad", text: "on a miss" }] as CanvasElement[];
    expect(suggest(els, { ops })).toEqual([expect.objectContaining({ kind: "edge", arrowId: "ad", patch: { missOf: "ac", order: 1, ops: ["view_page"] } })]);
  });
});

describe("reading real drawings, batch 2 (GH-98)", () => {
  const at = (x: number, y: number) => ({ x, y, width: 100, height: 60 });
  it("reads a status code or a format as a reply", () => {
    for (const label of ["202", "json", "html"]) {
      const els = [comp("lb", "load_balancer"), comp("api", "app_server"), arrow("c", "lb", "api"), arrow("r", "api", "lb"), { id: "r_t", type: "text", containerId: "r", text: label }] as CanvasElement[];
      expect(suggest(els), label).toEqual([expect.objectContaining({ kind: "drop", arrowId: "r" })]);
    }
  });

  it("does not read 'event' in an operation's name as an async call", () => {
    const ops = [{ name: "view_event", kind: "read" as const }, { name: "buy_ticket", kind: "write" as const }];
    const els = [comp("app", "app_server"), comp("db", "database"), arrow("a", "app", "db"), { id: "a_t", type: "text", containerId: "a", text: "view event" }] as CanvasElement[];
    expect(suggest(els, { ops })).toEqual([expect.objectContaining({ kind: "edge", patch: { ops: ["view_event"] } })]);
  });

  it("reads a shortened operation word ('celebs')", async () => {
    const { opsNamed } = await import("./suggest");
    const ops = [{ name: "post_tweet", kind: "write" as const }, { name: "celebrity_post", kind: "write" as const }];
    expect(opsNamed(["celebs", "skip", "push"], ops).map((o) => o.name)).toEqual(["celebrity_post"]);
    expect(opsNamed(["cel"], ops)).toEqual([]); // too short to be sure
  });

  it("offers copies once: after combining, the other copies are not offered as components", () => {
    const els = [comp("app", "app_server", at(0, 0)), ...box("d1", "DB", at(300, 0)), ...box("d2", "DB", at(310, 10)), ...box("d3", "DB", at(320, 20)), arrow("a", "app", "d1")] as CanvasElement[];
    const first = suggest(els);
    const after = accept(els, first);
    expect(suggest(after).filter((x) => x.kind === "node")).toEqual([]);
    const g = canvasToGraph(after).graph;
    expect(g.nodes.filter((n) => n.type === "database").map((n) => n.params)).toEqual([{ replicas: 3 }]);
  });
});
