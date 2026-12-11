import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STYLES, loadCorpus } from "./corpus";

const corpus = loadCorpus();

describe("drawing corpus", () => {
  it("has 7 scenarios x 4 styles", () => {
    const by = new Map<string, Set<string>>();
    for (const d of corpus) by.set(d.intent.scenario, (by.get(d.intent.scenario) ?? new Set()).add(d.intent.style));
    expect(by.size).toBe(7);
    for (const styles of by.values()) expect([...styles].sort()).toEqual([...STYLES].sort());
  });

  it.each(corpus.map((d) => [d.id, d] as const))("%s: files agree with each other", (_id, d) => {
    const live = new Map(d.elements.filter((e) => !e.isDeleted).map((e) => [e.id, e]));
    const scene = JSON.parse(readFileSync(d.png.replace(/\.png$/, ".excalidraw"), "utf8"));
    expect(scene.type).toBe("excalidraw");
    expect(existsSync(d.png)).toBe(true);
    expect(STYLES).toContain(d.intent.style);
    expect(d.id.endsWith(`-${d.intent.style}`)).toBe(true);
    expect(d.intent.why.length).toBeGreaterThan(10);

    const nodeIds = new Set(d.intent.nodes.map((n) => n.elementId));
    const referenced = [
      ...d.intent.nodes.flatMap((n) => [n.elementId, ...(n.copies ?? [])]),
      ...d.intent.edges.flatMap((e) => e.elementIds ?? []),
      ...d.intent.ignore,
    ];
    for (const id of referenced) expect(live.has(id), `${id} is on the board`).toBe(true);
    // Each drawn element is meant once: a node, a copy, an edge's arrow or ignored.
    expect(new Set(referenced).size).toBe(referenced.length);
    for (const e of d.intent.edges) {
      expect(nodeIds.has(e.from) && nodeIds.has(e.to)).toBe(true);
      if (e.missOf) expect(nodeIds.has(e.missOf)).toBe(true);
    }
    // Every arrow and line on the board is an edge's or ignored, so a reader's read-back can be
    // checked against all of it.
    const strokes = [...live.values()].filter((e) => e.type === "arrow" || e.type === "line").filter((e) => !(e.customData as { sdmPart?: unknown } | undefined)?.sdmPart);
    const meant = new Set(referenced);
    for (const s of strokes) expect(meant.has(s.id), `stroke ${s.id} is accounted for`).toBe(true);
  });

  it("holds out about a third, across scenarios and styles", () => {
    const held = corpus.filter((d) => d.intent.heldOut);
    expect(held.length / corpus.length).toBeGreaterThan(0.2);
    expect(held.length / corpus.length).toBeLessThan(0.45);
    expect(new Set(held.map((d) => d.intent.style)).size).toBe(Math.min(4, new Set(corpus.map((d) => d.intent.style)).size));
  });
});
