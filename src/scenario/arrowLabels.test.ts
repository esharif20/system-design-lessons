import { describe, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import { listSlices } from "@/src/content/slices";
import { graphToElements } from "@/src/whiteboard/palette";
import type { DesignGraph } from "@/src/contracts";
import type { Box } from "./board";
import { flows, placeLabels, shortLines } from "./arrowLabels";

const best = loadScenario("slice.url-shortener.redirect-storm.mid").referenceSolutions.find((r) => r.id === "full-design")!.graph;
const meets = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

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
  it.each(listSlices().flatMap((s) => s.referenceSolutions.map((r) => [`${s.id} ${r.id}`, r.graph] as const)))("%s: short, and off every arrow it names", (_, graph) => {
    const els = graphToElements(graph) as unknown as { id: string; x: number; y: number; width: number; height: number; points?: [number, number][] }[];
    const boxes = els.filter((e) => e.id.startsWith("ring_")).map((e) => ({ x: e.x, y: e.y, w: e.width, h: e.height }));
    const lines = flows(graph).map((f) => { const a = els.find((e) => e.id === `ar_${f.edgeIds[0]}`)!; const end = a.points?.at(-1) ?? [a.width, a.height]; return { key: f.key, text: shortLines(f), from: [a.x, a.y] as [number, number], to: [a.x + end[0], a.y + end[1]] as [number, number] }; });
    for (const l of lines) { expect(l.text.length).toBeLessThanOrEqual(2); for (const t of l.text) expect(t.length).toBeLessThanOrEqual(21); }
    for (const s of placeLabels(lines, boxes, 0.75).filter((x) => x.kind === "label")) {
      const l = lines.find((x) => x.key === s.key)!;
      for (let i = 0; i <= 200; i++) {
        const [x, y] = [0, 1].map((k) => (l.from[k] + ((l.to[k] - l.from[k]) * i) / 200) * 0.75);
        expect(x > s.x && x < s.x + s.w && y > s.y && y < s.y + s.h).toBe(false);
      }
    }
  });
});

it.each([0.3, 0.45, 0.6, 0.75, 0.83, 1])("labels cover no box and keep clear of each other at zoom %f", (zoom) => {
  const els = graphToElements(best) as unknown as { id: string; type: string; x: number; y: number; width: number; height: number; customData: { sdm?: { id: string } } }[];
  const boxes = els.filter((e) => e.id.startsWith("ring_")).map((e) => ({ x: e.x, y: e.y, w: e.width, h: e.height }));
  const lines = flows(best).map((f) => { const a = els.find((e) => e.id === `ar_${f.edgeIds[0]}`)!; return { key: f.key, text: shortLines(f), from: [a.x, a.y] as [number, number], to: [a.x + a.width, a.y + a.height] as [number, number] }; });
  const spots = placeLabels(lines, boxes, zoom);
  expect(spots).toHaveLength(lines.length);
  const labels = spots.filter((s) => s.kind === "label");
  for (const s of labels) {
    for (const b of boxes) expect(meets(s, { x: b.x * zoom, y: b.y * zoom, w: b.w * zoom, h: b.h * zoom })).toBe(false);
    for (const o of labels) if (o !== s) expect(meets(s, { x: o.x - 11, y: o.y - 11, w: o.w + 22, h: o.h + 22 })).toBe(false);
  }
  if (zoom >= 0.75) expect(labels).toHaveLength(lines.length);
});
