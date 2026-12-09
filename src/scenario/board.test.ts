import { describe, expect, it } from "vitest";
import { ComponentParams, COMPONENT_TYPES } from "@/src/contracts/components";
import { DesignGraph } from "@/src/contracts/graph";
import { createComponent } from "@/src/whiteboard/palette";
import { boardToGraph, CACHE_ASIDE_OFF, inferredCacheAside, nextSlot, PARAM_FIELDS, paramKeysFor, patchParams, patchSdm, type BoardElement } from "./board";
import { load, pruneNotes, save, type Store } from "./persist";

const comp = (type: Parameters<typeof createComponent>[0], id: string) => createComponent(type, 0, 0, id) as unknown as BoardElement;
const arrow = (id: string, from: string, to: string): BoardElement => ({
  id, type: "arrow", startBinding: { elementId: `el_${from}` }, endBinding: { elementId: `el_${to}` },
});

describe("palette -> canvas -> graph", () => {
  it("gives a valid DesignGraph", () => {
    const els = [comp("client", "c"), comp("app_server", "app"), comp("cache", "ca"), comp("database", "db"), arrow("a1", "c", "app"), arrow("a2", "app", "ca"), arrow("a3", "app", "db")];
    const { graph } = boardToGraph(els);
    expect(DesignGraph.safeParse(graph).success).toBe(true);
    expect(graph.nodes).toHaveLength(4);
    expect(graph.edges).toHaveLength(3);
  });
  it("skips bound label text without a warning", () => {
    const els = [comp("client", "c"), { id: "t", type: "text", containerId: "el_c" } as BoardElement];
    expect(boardToGraph(els).warnings).toEqual([]);
  });
});

describe("inspector edits change the graph", () => {
  it("node params and profile", () => {
    const orig = comp("app_server", "app");
    let app = patchParams(orig, "instances", 4);
    app = patchSdm(app, { profile: "go" });
    const { graph } = boardToGraph([app]);
    expect(graph.nodes[0].params).toEqual({ instances: 4 });
    expect(graph.nodes[0].profile).toBe("go");
    expect(patchParams(app, "instances", undefined)).toMatchObject({ customData: { sdm: { params: {} } } });
    expect(orig.version).toBeUndefined(); // original untouched
  });
  it("arrow fields", () => {
    const els = [comp("client", "c"), comp("app_server", "app"), patchSdm(arrow("a1", "c", "app"), { protocol: "grpc", fanout: 3, async: true, ops: ["read"] })];
    const e = boardToGraph(els).graph.edges[0];
    expect(e).toMatchObject({ protocol: "grpc", fanout: 3, async: true, ops: ["read"] });
  });
  it("shows the inferred cache-aside link and switches it off", () => {
    const base = [comp("app_server", "app"), comp("cache", "ca"), comp("database", "db"), arrow("a2", "app", "ca"), arrow("a3", "app", "db")];
    expect(boardToGraph(base).graph.edges.find((e) => e.id === "a3")?.missOf).toBe("a2");
    expect(inferredCacheAside(base, boardToGraph(base).graph).get("a3")).toEqual({ cacheEdge: "a2", on: true });
    const off = base.map((e) => (e.id === "a3" ? patchSdm(e, { [CACHE_ASIDE_OFF]: true }) : e));
    const g = boardToGraph(off).graph;
    expect(g.edges.find((e) => e.id === "a3")?.missOf).toBeUndefined();
    expect(g.edges.find((e) => e.id === "a3")?.order).toBe(0);
    expect(inferredCacheAside(off, g).get("a3")?.on).toBe(false);
  });
});

describe("param fields", () => {
  it.each(COMPONENT_TYPES)("%s fields match the contract exactly", (t) => {
    expect(PARAM_FIELDS[t].map((f) => f.key).sort()).toEqual(paramKeysFor(t).sort());
    for (const f of PARAM_FIELDS[t]) expect(ComponentParams[t].safeParse({ [f.key]: f.min }).success).toBe(true);
  });
  it("puts new components in free slots", () => {
    expect(nextSlot([])).toEqual({ x: 40, y: 110 });
    expect(nextSlot([comp("client", "c")])).toEqual({ x: 300, y: 110 });
  });
});

describe("persistence", () => {
  const mem = (): Store & { m: Map<string, string> } => {
    const m = new Map<string, string>();
    return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
  };
  it("keeps component notes by node id across a reload", () => {
    const s = mem();
    save(s, "x.1.y", { componentNotes: { app: "Stateless so it scales out." } });
    save(s, "x.1.y", { notes: "Overall" });
    expect(load(s, "x.1.y")).toMatchObject({ notes: "Overall", componentNotes: { app: "Stateless so it scales out." } });
  });
  it("survives corrupt storage and prunes notes for deleted nodes", () => {
    const s = mem();
    s.setItem("sdm:scenario:z", "{nope");
    expect(load(s, "z").notes).toBe("");
    expect(pruneNotes({ a: "keep", gone: "drop", b: "  " }, ["a", "b"])).toEqual({ a: "keep" });
  });
});
