import { describe, expect, it } from "vitest";
import { ComponentParams, COMPONENT_TYPES } from "@/src/contracts/components";
import { DesignGraph } from "@/src/contracts/graph";
import { createComponent } from "@/src/whiteboard/palette";
import { boardToGraph, CACHE_ASIDE_OFF, inferredCacheAside, nodeLabels, PARAM_FIELDS, paramKeysFor, patchParams, patchSdm, pickSpawn, resolveSelection, groupBox, type BoardElement } from "./board";
import { createComponentGroup, SIZE } from "@/src/whiteboard/kit";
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
  it("spawns inside the visible board, clear of the panels, and not on top of another component", () => {
    const desk = { scrollX: 0, scrollY: 0, zoom: 1, width: 1000, height: 700 };
    const size = { w: 168, h: 96 };
    const first = pickSpawn(desk, [], size);
    expect(first.x).toBeGreaterThanOrEqual(232); // right of the style sidebar
    expect(first.y).toBeGreaterThanOrEqual(100); // below the toolbar and its hint
    const second = pickSpawn(desk, [{ ...first, ...{ w: size.w, h: size.h } }], size);
    expect(second).not.toEqual(first);
    expect(second.x + size.w).toBeLessThanOrEqual(1000);
  });
  it("clears the toolbar and hint when a big screen steps the root font up", () => {
    const big = { scrollX: 0, scrollY: 0, zoom: 1, width: 1760, height: 1360, rem: 20 };
    const p = pickSpawn(big, [], { w: 168, h: 96 });
    expect(p.y).toBeGreaterThanOrEqual(125); // the hint ends about 117px down at a 20px root
    expect(p.x).toBeGreaterThanOrEqual(290); // the style panel grows with the root too
  });
  it("on a phone the second component still lands on the 390px canvas", () => {
    const phone = { scrollX: 0, scrollY: 0, zoom: 1, width: 390, height: 700 };
    const size = { w: 168, h: 96 };
    const a = pickSpawn(phone, [], size);
    const b = pickSpawn(phone, [{ ...a, w: size.w, h: size.h }], size);
    for (const p of [a, b]) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x + size.w).toBeLessThanOrEqual(390 - 64);
    }
    expect(b.y).toBeGreaterThan(a.y); // stacked, not pushed off the right edge
  });
  it("when the visible board is full it carries on below, never on top of another shape", () => {
    const phone = { scrollX: 0, scrollY: 0, zoom: 1, width: 390, height: 500 };
    const size = { w: 168, h: 96 };
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (let i = 0; i < 8; i++) {
      const p = pickSpawn(phone, placed, size);
      expect(placed.every((q) => p.y >= q.y + q.h || q.y >= p.y + size.h || p.x >= q.x + q.w || q.x >= p.x + size.w)).toBe(true);
      placed.push({ ...p, ...size });
    }
  });
  it("follows the scroll and zoom of the board", () => {
    const p = pickSpawn({ scrollX: -1000, scrollY: -500, zoom: 2, width: 1000, height: 700 }, [], { w: 100, h: 60 });
    expect(p.x).toBeCloseTo(232 / 2 + 1000);
    expect(p.y).toBeCloseTo(100 / 2 + 500);
  });
});

describe("selecting a kit shape", () => {
  const withMark = (): BoardElement[] => [comp("database", "db"), { id: "m1", type: "line", customData: { sdmPart: { of: "db" } } }, { id: "m2", type: "line", customData: { sdmPart: { of: "db" } } }];
  it("a whole group is one component", () => {
    expect(resolveSelection(withMark(), ["m1", "el_db", "m2"])).toEqual({ elementId: "el_db", kind: "node", sdmId: "db" });
    expect(resolveSelection(withMark(), ["m1"])).toEqual({ elementId: "el_db", kind: "node", sdmId: "db" });
  });
  it("an arrow is an edge; a mix or two components is nothing", () => {
    const els = [...withMark(), comp("cache", "ca"), arrow("a1", "ca", "db")];
    expect(resolveSelection(els, ["a1"])).toMatchObject({ kind: "edge", sdmId: "a1" });
    expect(resolveSelection(els, ["a1", "el_db"])).toBeNull();
    expect(resolveSelection(els, ["el_db", "el_ca"])).toBeNull();
  });
});

describe("component names", () => {
  it("uses the text on the board, else the fallback", () => {
    const els = [comp("cache", "c1"), { id: "t", type: "text", containerId: "el_c1", text: "Timeline\ncache" } as BoardElement & { text: string }];
    const label = nodeLabels(els, (id) => `fallback ${id}`);
    expect(label("c1")).toBe("Timeline cache");
    expect(label("zz")).toBe("fallback zz");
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

// The Open notes button goes under the whole drawing, not under the label's box, which ends above
// the rate limiter's neck and the client's base.
describe("groupBox", () => {
  const group = (type: Parameters<typeof createComponentGroup>[0]) =>
    createComponentGroup(type, 300, 200, "n") as unknown as BoardElement[];
  it("spans every part of a component, so it reaches the rate limiter's neck and the client's base", () => {
    for (const type of ["rate_limiter", "client"] as const) {
      const els = group(type);
      const b = groupBox(els, els.find((e) => e.id === "el_n")!);
      expect(b, type).toEqual({ x: 300, y: 200, w: SIZE[type].w, h: SIZE[type].h });
    }
  });
  it("skips deleted parts and other groups' parts", () => {
    const els = [...group("rate_limiter"), { id: "x", type: "rectangle", x: 0, y: 0, width: 999, height: 999, groupIds: ["grp_other"] } as BoardElement];
    // The funnel and the outline over the whole box both reach below the label rectangle.
    for (const i of [0, 1]) els[i] = { ...els[i], isDeleted: true };
    const b = groupBox(els, els.find((e) => e.id === "el_n")!);
    expect(b).toEqual({ x: 300, y: 200, w: 176, h: 52 });
  });
  it("is the element's own box when it is in no group", () => {
    const el = { id: "a", type: "rectangle", x: 5, y: 6, width: 7, height: 8 } as BoardElement;
    expect(groupBox([el], el)).toEqual({ x: 5, y: 6, w: 7, h: 8 });
  });
});
