// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { graphHash, type DesignGraph } from "@/src/contracts/graph";
import { DataModel, Domain } from "@/src/contracts/scenario";
import { countCosts } from "@/src/sim/counts";
import { boardToModel, patchEntity, patchStoreKind, resolveEntitySelection, storesOnBoard, type BoardElement } from "@/src/scenario/board";
import { canvasToGraph } from "./toGraph";
import { canvasToModel } from "./toModel";
import { createEntityCard, domainCards, modelToElements } from "./palette";
import { createComponent } from "./kit";

import "./testEnv";
const { convertToExcalidrawElements, restoreElements, serializeAsJSON } = await import("@excalidraw/excalidraw");
const toCanvas = (sk: unknown[]) => convertToExcalidrawElements(sk as never) as never[];
const reload = (els: never[]) => restoreElements(JSON.parse(serializeAsJSON(els, {} as never, {}, "local")).elements, null) as never[];

// Users with positions at organisations, kept in two databases (example sizes, ours).
const domain = Domain.parse({
  entities: [
    { id: "user", label: "User", count: 1000 },
    { id: "position", label: "Position", count: 3000 },
    { id: "org", label: "Organisation", count: 200 },
  ],
  relationships: [
    { id: "positions", from: "user", to: "position", cardinality: "one_to_many", per: 3 },
    { id: "works_at", from: "position", to: "org", cardinality: "many_to_one", per: 1 },
  ],
});
const graph: DesignGraph = {
  version: 1,
  nodes: [
    { id: "app", type: "app_server", profile: "generic", params: {} },
    { id: "docs", type: "database", profile: "generic", params: {} },
    { id: "pg", type: "database", profile: "postgres", params: {} },
  ],
  edges: [
    { id: "e1", from: "app", to: "docs", protocol: "http1_json", fanout: 1, order: 0, async: false },
    { id: "e2", from: "app", to: "pg", protocol: "http1_json", fanout: 1, order: 0, async: false },
  ],
};
const model = DataModel.parse({
  stores: [{ id: "docs", kind: "document" }, { id: "pg", kind: "relational" }],
  entities: [
    { id: "user", label: "User", store: "docs", count: 1000 },
    { id: "position", label: "Position", store: "docs", count: 3000 },
    { id: "org", label: "Organisation", store: "pg", count: 200 },
  ],
  relationships: [
    { id: "positions", from: "user", to: "position", cardinality: "one_to_many", per: 3, storage: "embedded" },
    { id: "works_at", from: "position", to: "org", cardinality: "many_to_one", per: 1, storage: "reference" },
  ],
});

describe("data-model layer of the board", () => {
  it("round trips a reference model through the board, save and reload; the design graph is unchanged", () => {
    const els = reload(toCanvas(modelToElements(graph, model)));
    expect(canvasToModel(els, domain)).toEqual({ model, warnings: [] });
    const g = canvasToGraph(els);
    expect(graphHash(g.graph)).toBe(graphHash(graph));
    expect(g.warnings).toEqual([]); // cards are not doodles
  });

  it("counts what was drawn exactly as it counts the model", () => {
    const drawn = canvasToModel(reload(toCanvas(modelToElements(graph, model))), domain).model!;
    const op = { id: "p", label: "p", kind: "read" as const, perSecond: 1, entity: "user", follow: ["positions", "works_at"] };
    expect(countCosts(drawn, [op])).toEqual(countCosts(model, [op]));
  });

  it("starts a board with every entity's card and asks for each choice", () => {
    const els = toCanvas([createComponent("database", 0, 0, "db"), ...domainCards(domain, 0, 200)]);
    expect(canvasToModel(els, domain)).toEqual({
      model: null,
      warnings: ["Choose which database keeps User.", "Choose which database keeps Position.", "Choose which database keeps Organisation."],
    });
  });

  it("builds a partial model as choices are made, defaulting an unset store to relational", () => {
    const els = toCanvas([
      createComponent("database", 0, 0, "db"),
      createEntityCard(domain.entities[0], 0, 200, { store: "db", storage: { positions: "embedded" } }),
      createEntityCard(domain.entities[1], 200, 200, { store: "db" }),
      createEntityCard(domain.entities[2], 400, 200, {}),
    ]);
    const { model: m, warnings } = canvasToModel(els, domain);
    expect(m).toMatchObject({ stores: [{ id: "db", kind: "relational" }], relationships: [{ id: "positions", storage: "embedded" }] });
    expect(m!.entities.map((e) => e.id)).toEqual(["user", "position"]);
    expect(warnings).toEqual(["Choose which database keeps Organisation."]);
  });

  it("refuses embedding across two databases, and ignores unknown, second and deleted cards", () => {
    const els = toCanvas([
      createComponent("database", 0, 0, "a"),
      createComponent("database", 300, 0, "b"),
      createEntityCard(domain.entities[0], 0, 200, { store: "a", storage: { positions: "embedded" } }),
      createEntityCard(domain.entities[1], 200, 200, { store: "b", storage: { works_at: "copied" } }),
      createEntityCard(domain.entities[2], 400, 200, { store: "b" }),
      { ...createEntityCard({ id: "tag", label: "Tag" }, 600, 200), id: "card_tag" },
      { ...createEntityCard(domain.entities[0], 800, 200), id: "card_user_2" },
    ]);
    const deleted = { ...createEntityCard({ id: "tag", label: "Tag" }, 0, 400), id: "gone" };
    const { model: m, warnings } = canvasToModel([...els, { ...(toCanvas([deleted])[0] as object), isDeleted: true } as never], domain);
    expect(warnings).toEqual([
      "Ignored a card for tag, which this scenario does not have.",
      "Ignored a second User card.",
      "User to Position cannot be embedded across two databases: keep both in one, or store a reference.",
    ]);
    expect(m!.relationships.map((r) => r.id)).toEqual(["works_at"]);
  });
});

describe("board helpers for the data model", () => {
  const els = toCanvas([createComponent("database", 0, 0, "db"), createEntityCard(domain.entities[0], 0, 200, {}, { labels: true })]) as BoardElement[];
  // Conversion gives elements new ids, so the card is found by its entity data.
  const card = els.find((e) => (e.customData?.sdmEntity as { id?: string } | undefined)?.id === "user")!;
  const label = els.find((e) => e.containerId === card.id)!;

  it("patches a card's store and storage, keeping earlier choices", () => {
    const a = patchEntity(card, { store: "db", storage: { positions: "reference" } });
    const b = patchEntity(a, { storage: { other: "copied" } });
    expect(b.customData?.sdmEntity).toEqual({ id: "user", store: "db", storage: { positions: "reference", other: "copied" } });
    expect(b.version).toBe((card.version ?? 0) + 2);
  });

  it("sets a database's kind, which the model reads", () => {
    const db = patchStoreKind(els[0], "graph");
    const withStore = [db, patchEntity(card, { store: "db" })];
    expect(boardToModel(withStore, domain).model?.stores).toEqual([{ id: "db", kind: "graph" }]);
  });

  it("selects a card by itself or its label, and nothing else", () => {
    expect(resolveEntitySelection(els, [card.id])).toEqual({ elementId: card.id, entityId: "user" });
    expect(resolveEntitySelection(els, [label.id])).toEqual({ elementId: card.id, entityId: "user" });
    expect(resolveEntitySelection(els, [card.id, els[0].id])).toBeNull();
    expect(resolveEntitySelection(els, [els[0].id])).toBeNull();
  });

  it("lists the databases a card can be kept in, by the names on the board", () => {
    expect(storesOnBoard(els, (id) => `DB ${id}`)).toEqual([{ id: "db", label: "DB db" }]);
  });
});
