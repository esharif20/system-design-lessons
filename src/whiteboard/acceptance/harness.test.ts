// @vitest-environment jsdom
// The harness itself, on a board built by Excalidraw's own converter (not the corpus: that is drawn in
// the real board by another lane). Checks that a correct reading passes, a wrong one is caught at the
// right stage, and that an accepted attach survives a drag and a re-export.
import "../testEnv";
import { describe, expect, it } from "vitest";
import { canvasToGraph } from "../toGraph";
import { accept, suggest, type El } from "../read/suggest";
import { acceptByIntent, canonical, diff, evaluate, intendedGraph, judge, canonOf } from "./harness";
import type { Drawing, Intent } from "./intent";
import { resolveScenario } from "./scenario";
import { reportMarkdown } from "./report";
import { scene } from "../read/suggest";

const { convertToExcalidrawElements, restoreElements, serializeAsJSON } = await import("@excalidraw/excalidraw");

const box = (id: string, x: number, y: number, text: string) => ({ type: "rectangle" as const, id, x, y, width: 140, height: 70, label: { text } });
const arrow = (id: string, x: number, y: number, w: number, h: number, start?: string, end?: string, text?: string) => ({
  type: "arrow" as const,
  id,
  x,
  y,
  width: w,
  height: h,
  points: [[0, 0], [w, h]] as [number, number][],
  ...(start ? { start: { id: start } } : {}),
  ...(end ? { end: { id: end } } : {}),
  ...(text ? { label: { text } } : {}),
});

// one-database-melts drawn freehand: plain labelled boxes, a near-miss arrow into the cache, a note.
function freehand(): El[] {
  return convertToExcalidrawElements([
    box("users", 0, 0, "Users"),
    box("lb", 250, 0, "Load balancer"),
    box("app", 500, 0, "App servers x4"),
    box("cache", 750, -150, "Redis"),
    box("db", 750, 150, "Postgres"),
    arrow("a1", 140, 35, 110, 0, "users", "lb"),
    arrow("a2", 390, 35, 110, 0, "lb", "app"),
    arrow("a3", 640, 20, 105, -115, "app", undefined, "view_product"), // stops 5 px short of the cache
    arrow("a4", 640, 50, 110, 135, "app", "db"),
    { type: "text", id: "note", x: 0, y: 300, text: "Peak: 900 req/s at the sale" },
  ] as never) as unknown as El[];
}

const intent = (els: El[]): Intent => {
  const textOwner = (t: string) => els.find((e) => e.type !== "text" && els.some((x) => x.type === "text" && x.containerId === e.id && (x as { text?: string }).text === t))!.id;
  const id = { users: textOwner("Users"), lb: textOwner("Load balancer"), app: textOwner("App servers x4"), cache: textOwner("Redis"), db: textOwner("Postgres") };
  return {
    scenario: "one-database-melts",
    style: "freehand",
    heldOut: false,
    nodes: [
      { elementId: id.users, type: "client", params: {} },
      { elementId: id.lb, type: "load_balancer", params: {} },
      { elementId: id.app, type: "app_server", params: { instances: 4 } },
      { elementId: id.cache, type: "cache", params: {} },
      { elementId: id.db, type: "database", params: {} },
    ],
    edges: [
      { from: id.users, to: id.lb },
      { from: id.lb, to: id.app },
      { from: id.app, to: id.cache, ops: ["view_product"] },
      { from: id.app, to: id.db },
    ],
    ignore: [els.find((e) => e.type === "text" && !e.containerId)!.id],
    why: "cache in front of the database for product views",
  };
};

const scenarios = (id: string) => resolveScenario(id);

describe("acceptance harness", () => {
  it("resolves every scenario the corpus names", () => {
    for (const id of ["one-database-melts", "cache-goes-down", "burst-you-cannot-absorb", "slice.video-streaming.play-position", "ticketing/event-page", "ride-hailing/stadium-requests", "home-timeline"]) {
      const s = resolveScenario(id);
      expect(s.testCases.length, id).toBeGreaterThan(0);
      expect(s.ops.length, id).toBeGreaterThan(0);
    }
    expect(() => resolveScenario("no-such-thing")).toThrow();
  });

  it("names both graphs the same way, so the same meaning gives the same graph", () => {
    const els = freehand();
    const i = intent(els);
    const canon = canonOf(scene(els));
    const a = intendedGraph(i, canon).graph;
    const b = canonical({ ...a, edges: [...a.edges].reverse().map((e, k) => ({ ...e, id: `x${k}`, missOf: e.missOf ? "?" : undefined })) });
    expect(a.edges.find((e) => e.to === canon(i.nodes[4].elementId))?.missOf).toBeTruthy(); // cache-aside inferred on the intent too
    expect(diff(a, a)).toEqual({ missingNodes: [], extraNodes: [], nodeAttrs: [], missingEdges: [], extraEdges: [], edgeAttrs: [] });
    expect(diff(a, b).edgeAttrs.length).toBeGreaterThan(0);
  });

  it("taps only the cards that match the intent", () => {
    const els = freehand();
    const i = intent(els);
    const canon = canonOf(scene(els));
    const want = intendedGraph(i, canon).graph;
    const wrongType = suggest(els).find((s) => s.kind === "node" && s.label === "Redis")!;
    expect(judge(wrongType, els, want, new Set(), canonOf)).toBe(true);
    expect(judge({ ...wrongType, type: "database" } as never, els, want, new Set(), canonOf)).toBe(false);
    const r = acceptByIntent(els, want, new Set(i.ignore), resolveScenario("one-database-melts").ops);
    expect(r.judged.filter((j) => j.right).map((j) => j.suggestion.kind).sort()).toEqual(expect.arrayContaining(["bind", "node", "node", "node", "node", "node", "params"]));
  });

  it("a freehand board read right gives the intended verdict, with every stage passing", () => {
    const els = freehand();
    const row = evaluate({ id: "t1", elements: els, intent: intent(els) }, scenarios, { real: true });
    expect(row.tier1).toEqual({ accounted: [], untapped: [], ignoredRead: [], entryPoints: true, pure: true });
    expect(row.diff).toEqual({ missingNodes: [], extraNodes: [], nodeAttrs: [], missingEdges: [], extraEdges: [], edgeAttrs: [] });
    expect(row.verdictMatches).toBe(true);
    expect(row.real?.ok).toBe(true);
    expect(row.stage).toBe("none");
    expect(row.taps.manual).toBe(0);
    expect(row.rightShare).toBe(1);
  });

  it("a drawing the reader cannot place breaks at scene→reader", () => {
    const base = freehand();
    const els = base.map((e) => ((e as { text?: string }).text === "Postgres" ? { ...e, text: "Blob of state", originalText: "Blob of state" } : e)) as El[];
    const row = evaluate({ id: "t2", elements: els, intent: intent(base) }, scenarios);
    expect(row.diff.missingNodes.length).toBe(1);
    expect(row.stage).toBe("scene→reader");
    expect(row.taps.manual).toBeGreaterThan(0);
  });

  it("an intent naming elements not in the export breaks at draw→scene", () => {
    const els = freehand();
    const i = intent(els);
    const row = evaluate({ id: "t3", elements: els, intent: { ...i, edges: [...i.edges, { from: "ghost", to: i.nodes[0].elementId }] } }, scenarios);
    expect(row.stage).toBe("draw→scene");
    const d: Drawing = { id: "t4", elements: [], intent: i, error: "export: bad json" };
    expect(evaluate(d, scenarios).stage).toBe("draw→scene");
  });

  it("writes one row per drawing, held-out apart", () => {
    const els = freehand();
    const a = evaluate({ id: "open", elements: els, intent: intent(els) }, scenarios);
    const b = evaluate({ id: "held", elements: els, intent: { ...intent(els), heldOut: true } }, scenarios);
    const md = reportMarkdown([a, b]);
    expect(md).toMatch(/Used while fixing the reader[\s\S]*\| one-database-melts\/open[\s\S]*Held out[\s\S]*\| one-database-melts\/held/);
  });

  // Tier 1.5: Excalidraw repairs bindings on load; an attach the board does not list would be dropped.
  it("an accepted attach survives dragging the box and re-exporting", () => {
    const els = freehand();
    const bind = suggest(els).find((s) => s.kind === "bind")!;
    const node = suggest(els).filter((s) => s.kind === "node");
    const accepted = accept(els, [...node, bind]) as El[];
    const moved = accepted.map((e) => (e.id === bind.elementId ? { ...e, x: (e.x ?? 0) + 40, y: (e.y ?? 0) + 25 } : e));
    const json = serializeAsJSON(moved as never, { viewBackgroundColor: "#fff" } as never, {}, "local");
    const restored = restoreElements(JSON.parse(json).elements, null, { repairBindings: true } as never) as unknown as El[];
    const a = restored.find((e) => e.id === bind.arrowId)!;
    expect((bind.end === "end" ? a.endBinding : a.startBinding)?.elementId).toBe(bind.elementId);
    const g = canvasToGraph(restored.filter((e) => !(e.type === "text" && e.containerId))).graph;
    expect(g.edges.some((e) => e.to === bind.elementId || e.from === bind.elementId)).toBe(true);
  });
});
