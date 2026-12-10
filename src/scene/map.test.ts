// The book page's chapter maps (GH-53): every name and caption finds a slot at card size, so no
// label folds into a button inside the card's link, and the maps use only the lesson kit's ops.
import { describe, expect, it } from "vitest";
import { ch01Map } from "@/content/ddia-1e/ch01/scenes/map";
import { ch02Map } from "@/content/ddia-1e/ch02/scenes/map";
import { bindStep } from "./bind";
import { frameAndPlace } from "./labels";

const CARD = { desktop: { w: 856, h: 428 }, phone: { w: 318, h: 318 } };

describe.each([ch01Map, ch02Map])("chapter $chapter map", (map) => {
  const step = bindStep(map.scene.steps[0], map.metrics);
  const { entities, links } = map.scene;
  it("places every label on the desktop card", () => {
    const { placed } = frameAndPlace({ entities, links, view: step, focus: step.camera.focus, stage: CARD.desktop });
    expect(placed.unplaced).toEqual([]);
  });
  it("places every name on the phone card (captions dropped)", () => {
    const show = map.phoneShow ?? step.show;
    const view = { ...step, show, tags: {}, linkTags: {} };
    const { placed } = frameAndPlace({ entities, links, view, focus: show, stage: CARD.phone });
    expect(placed.unplaced).toEqual([]);
  });
  it("draws only ops its legend lists", () => {
    expect(step.flows.filter((f) => !map.scene.legend.includes(f.op))).toEqual([]);
  });
});

describe("chapter 2 map", () => {
  const step = bindStep(ch02Map.scene.steps[0], ch02Map.metrics);
  it("draws the models as peers: nothing points from relational to the newer models", () => {
    expect(ch02Map.scene.links.filter((l) => l.from === "rel")).toEqual([]);
  });
  it("names all three graph languages, Datalog included", () => {
    expect(step.linkTags?.["a-graph"]).toMatch(/Cypher.*SPARQL.*Datalog/);
  });
});
