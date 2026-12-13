import { describe, expect, it } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { frameAndPlace } from "@/src/scene/labels";
import { designFrame, pathTo, stageFor, widestFrame } from "./replay";
import { runForReal, waitingAt } from "./run";
import { storyOf } from "./story";

const g = DesignGraph.parse({
  version: 1,
  nodes: [
    { id: "c", type: "client", profile: "browser" },
    { id: "app", type: "app_server", profile: "generic", params: { instances: 2 } },
    { id: "cache", type: "cache", profile: "generic", params: { capacityKeys: 500 } },
    { id: "db", type: "database", profile: "generic" },
    { id: "q", type: "queue", profile: "generic", params: { consumers: 1 } },
    { id: "w", type: "database", profile: "generic", params: { serviceMs: 20 } },
  ],
  edges: [
    { id: "e1", from: "c", to: "app" },
    { id: "e2", from: "app", to: "cache" },
    { id: "e3", from: "app", to: "db", order: 1, missOf: "e2" },
    { id: "e4", from: "app", to: "q", ops: ["put"], async: true },
    { id: "e5", from: "q", to: "w" },
  ],
});
const tc = TestCase.parse({ id: "t", label: "t", seed: 1, load: { rps: 400, durationS: 10, operations: [{ name: "get", share: 0.8, kind: "read" }, { name: "put", share: 0.2, kind: "write" }] } });

describe("designFrame", () => {
  const run = runForReal(g, tc, 1, { requests: 20_000 });

  it("rides dots on every used edge at its measured rate, and lights the cache's hits as replies", () => {
    const v = designFrame(g, run, 0.5);
    expect(v.flows.find((f) => f.link === "e1")!.perSecond).toBeCloseTo(400, 0);
    const replies = v.flows.find((f) => f.link === "e2" && f.op === "reply")!;
    expect(replies.perSecond).toBeCloseTo(run.phases[0].edges.e2 * run.nodes.find((n) => n.id === "cache")!.cache!.hitRate, 5);
  });

  it("fills the queue with its real backlog", () => {
    const q = run.nodes.find((n) => n.id === "q")!.queue!;
    expect(q.growing).toBe(true);
    expect(waitingAt(q, 10)).toBeGreaterThan(waitingAt(q, 1));
    expect(designFrame(g, run, 1).queueFill!.q).toBe(5);
    expect(designFrame(g, run, 1).tags.q).toMatch(/^[\d,]+ waiting$/);
  });

  it("shows one number a box", () => {
    for (const t of [0, 0.3, 1]) {
      const v = designFrame(g, run, t);
      for (const n of g.nodes.filter((n) => n.type !== "client")) {
        const said = [v.util[n.id], v.tags[n.id], v.flags.find((f) => f.at === n.id)].filter((x) => x !== undefined);
        expect(said, `${n.id} at ${t}`).toHaveLength(1);
      }
      expect(v.flows.every((f) => f.quiet)).toBe(true);
    }
  });

  it("takes a box down for the test's own failure and brings it back", () => {
    const failing = TestCase.parse({ ...tc, failures: [{ nodeId: "db", atS: 4, durationS: 3, kind: "down" }] });
    const r = runForReal(g, failing, 1, { requests: 20_000 });
    expect(designFrame(g, r, 0.2).links.e3).toBe("active");
    expect(designFrame(g, r, 0.5)).toMatchObject({ down: ["db"], links: { e3: "cut" } });
    expect(designFrame(g, r, 0.9)).toMatchObject({ down: [], links: { e3: "active" } });
  });

  // Neon's review: labels piled up, ran off the edge, and swapped in and out as it played.
  it("places labels once for the whole run, inside the stage and clear of each other", () => {
    const failing = TestCase.parse({ ...tc, failures: [{ nodeId: "w", atS: 4, durationS: 3, kind: "down" }] });
    const r = runForReal(g, failing, 1, { requests: 20_000 });
    for (const tall of [false, true]) {
      const s = stageFor(g, r, storyOf(r, g), (id) => id, tall);
      const stage = { w: tall ? 332 : 1088, h: s.height };
      const { placed } = frameAndPlace({ entities: s.entities, links: s.links, view: s.placeFor, focus: s.placeFor.show, stage, blocksFirst: true });
      const boxes = [...placed.labels.values()].filter((l) => !l.unplaced && !l.hidden).map((l) => l.box);
      expect(boxes.length).toBeGreaterThan(3);
      boxes.forEach((a, i) => {
        expect(a.x >= 0 && a.y >= 0 && a.x + a.w <= stage.w && a.y + a.h <= stage.h).toBe(true);
        for (const b of boxes.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
      });
      // Nothing it says later is wider than what the labels were placed for.
      expect(widestFrame(s.graph, r, s.entities).tags).toEqual(s.placeFor.tags);
    }
  });

  it("draws the way to the boxes that matter on a phone", () => {
    expect(pathTo(g, ["w"]).nodes.map((n) => n.id)).toEqual(["c", "app", "q", "w"]);
  });
});
