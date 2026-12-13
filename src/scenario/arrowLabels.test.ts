import { describe, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import { listSlices } from "@/src/content/slices";
import { graphToElements } from "@/src/whiteboard/palette";
import type { DesignGraph } from "@/src/contracts";
import { boxOf, isOutline, type El } from "@/src/whiteboard/outline";
import { flows, placeLabels, shortLines } from "./arrowLabels";
import { arrowShape, hits, zoomBox } from "./placement";

const best = loadScenario("slice.url-shortener.redirect-storm.mid").referenceSolutions.find((r) => r.id === "full-design")!.graph;

describe("what an arrow carries (GH-120)", () => {
  it("follows operations down the design, and says which reads are misses", () => {
    const by = new Map(flows(best).map((f) => [f.key, f]));
    expect(shortLines(by.get("client>lb")!)).toEqual(["all"]);
    expect(shortLines(by.get("lb>app")!)).toEqual(["redirect", "click event"]);
    expect(by.get("app>db")!.ops).toEqual([{ name: "redirect", onMiss: true }]);
    expect(shortLines(by.get("counter>clicks")!)).toEqual(["click event"]);
  });
  it("gives an unnamed edge only the operations that reach it, and joins edges on one line", () => {
    const edge = (id: string, from: string, to: string, ops?: string[]) => ({ id, from, to, ops, protocol: "grpc" as const, fanout: 1, order: 0, async: false });
    const node = (id: string) => ({ id, type: "app_server" as const, profile: "go", params: {} });
    const g: DesignGraph = { version: 1, nodes: ["a", "b", "c", "d"].map(node), edges: [edge("1", "a", "b", ["write"]), edge("2", "b", "c"), edge("3", "a", "d", ["read"]), edge("4", "a", "d", ["write"])] };
    expect(flows(g).map((f) => [f.key, shortLines(f)])).toEqual([["a>b", ["write"]], ["b>c", ["write"]], ["a>d", ["all"]]]);
    expect(shortLines(flows({ ...g, edges: [edge("1", "a", "b")] }, ["redirect"])[0])).toEqual(["redirect"]);
  });
});

describe("a label's words", () => {
  const flow = (...names: string[]) => ({ key: "a>b", from: "a", to: "b", edgeIds: ["1"], ops: names.map((name) => ({ name, onMiss: false })), all: false });
  it("take two lines at most, and count what is left out", () => {
    expect(shortLines(flow("read", "write", "list"))).toEqual(["read,", "write, list"]);
    expect(shortLines(flow("load_profile", "update_profile", "match_history", "record_match", "leaderboard_read"))).toEqual(["load profile", "+4 more"]);
    expect(shortLines(flow("refresh_the_old_home_timeline"))).toEqual(["refresh the old", "home timeline"]);
  });
  it.each(listSlices().flatMap((s) => s.referenceSolutions.map((r) => [`${s.id} ${r.id}`, r.graph] as const)))("%s: short", (_, graph) => {
    for (const f of flows(graph)) { const text = shortLines(f); expect(text.length).toBeLessThanOrEqual(2); for (const t of text) expect(t.length).toBeLessThanOrEqual(21); }
  });
});

// That no label covers anything is placement.test.ts, over every design. Here: each arrow always answers.
describe("where the labels go", () => {
  const els = graphToElements(best) as unknown as El[];
  const boxes = els.filter(isOutline).map((e) => ({ key: e.id, ...boxOf([e]) }));
  const arrows = flows(best).map((f) => ({ key: f.key, flow: f, ...arrowShape(els.find((e) => e.id === `ar_${f.edgeIds[0]}`)!) }));
  const at = (zoom: number) => placeLabels(arrows, { boxes: boxes.map((b) => ({ key: b.key, ...zoomBox(b, zoom) })) }, zoom).labels;
  it.each([0.3, 0.45, 0.6, 0.75, 0.83, 1])("one for every arrow at zoom %f, and none shares a place", (zoom) => {
    const labels = at(zoom);
    expect(labels.map((l) => l.key)).toEqual(arrows.map((a) => a.key));
    const drawn = labels.filter((l) => l.kind !== "none");
    for (const a of drawn) for (const b of drawn) if (a !== b) expect(hits(a, b)).toBe(false);
    if (zoom >= 0.75) expect(labels.filter((l) => l.kind === "label").length).toBeGreaterThanOrEqual(arrows.length - 1);
  });
  it("marks the arrow where words have no room", () => {
    const [a] = arrows;
    const { path } = arrowShape({ points: [[0, 0], [40, 0]] });
    const walls = [{ key: "up", x: -50, y: -100, w: 200, h: 88 }, { key: "down", x: -50, y: 12, w: 200, h: 88 }];
    expect(placeLabels([{ ...a, path, lines: [] }], { boxes: walls }, 1).labels[0].kind).toBe("dot");
    expect(placeLabels([{ ...a, path, lines: [] }], { rects: [{ x: -50, y: -50, w: 200, h: 100 }] }, 1).labels[0].kind).toBe("none");
  });
});
