// The data-model layer of a board (ADR 0009): database components are the stores, with their
// `storeKind`, and entity cards say which store each domain entity is kept in and how each of its
// relationships is stored. The scenario's domain supplies sizes; the board supplies only choices.
// Pure and structural, like canvasToGraph: no Excalidraw import.
import { DataModel, DataModelKind, Storage, type Domain } from "@/src/contracts/scenario";
import type { CanvasElement, SdmEntityData } from "./types";

type Sdm = Record<string, unknown>;
const sdmOf = (el: CanvasElement): Sdm | undefined => el.customData?.sdm as Sdm | undefined;
export const entityOf = (el: CanvasElement): SdmEntityData | undefined => el.customData?.sdmEntity as SdmEntityData | undefined;

// A store's kind as the board records it. Unset means relational: the database most people draw
// first, and what the inspector shows until they change it.
export const storeKindOf = (el: CanvasElement): DataModelKind => DataModelKind.safeParse(sdmOf(el)?.storeKind).data ?? "relational";

// The model so far, and a warning for every choice still missing. A partial model is still counted:
// grading reports what it cannot answer (domainGaps, count errors) rather than refusing it.
export function canvasToModel(elements: readonly CanvasElement[], domain: Domain): { model: DataModel | null; warnings: string[] } {
  const warnings: string[] = [];
  const live = elements.filter((e) => !e.isDeleted && !(e.type === "text" && e.containerId));
  const stores = new Map<string, { id: string; kind: DataModelKind; label?: string }>();
  for (const el of live) {
    const sdm = sdmOf(el);
    if (sdm?.type !== "database" || typeof sdm.id !== "string" || stores.has(sdm.id)) continue;
    stores.set(sdm.id, { id: sdm.id, kind: storeKindOf(el), ...(typeof sdm.label === "string" ? { label: sdm.label } : {}) });
  }

  const label = new Map(domain.entities.map((e) => [e.id, e.label]));
  const cards = new Map<string, SdmEntityData>();
  for (const el of live) {
    const card = entityOf(el);
    if (!card) continue;
    if (!label.has(card.id)) warnings.push(`Ignored a card for ${card.id}, which this scenario does not have.`);
    else if (cards.has(card.id)) warnings.push(`Ignored a second ${label.get(card.id)} card.`);
    else cards.set(card.id, card);
  }

  const entities: DataModel["entities"] = [];
  for (const e of domain.entities) {
    const card = cards.get(e.id);
    if (!card) warnings.push(`${e.label} is not on the board.`);
    else if (!card.store || !stores.has(card.store)) warnings.push(`Choose which database keeps ${e.label}.`);
    else entities.push({ id: e.id, label: e.label, store: card.store, count: e.count });
  }

  const placed = new Map(entities.map((e) => [e.id, e]));
  const relationships: DataModel["relationships"] = [];
  for (const r of domain.relationships) {
    const a = placed.get(r.from);
    const b = placed.get(r.to);
    if (!a || !b) continue; // the entity's own warning says what to do
    const storage = Storage.safeParse(cards.get(r.from)?.storage?.[r.id]).data;
    const name = r.label ?? `${label.get(r.from)} to ${label.get(r.to)}`;
    if (!storage) warnings.push(`Choose how ${name} is stored.`);
    else if (storage === "embedded" && a.store !== b.store) warnings.push(`${name} cannot be embedded across two databases: keep both in one, or store a reference.`);
    else relationships.push({ id: r.id, from: r.from, to: r.to, ...(r.label ? { label: r.label } : {}), cardinality: r.cardinality, per: r.per, storage });
  }

  if (stores.size === 0 || entities.length === 0) return { model: null, warnings };
  // Only stores that keep something: an unused database has no part in the model.
  const used = new Set(entities.map((e) => e.store));
  return { model: DataModel.parse({ stores: [...stores.values()].filter((s) => used.has(s.id)), entities, relationships }), warnings };
}
