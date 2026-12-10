import type { DesignGraph } from "@/src/contracts/graph";
import type { DataModel, Domain } from "@/src/contracts/scenario";
import type { SdmEntityData } from "./types";

import { createComponent, createComponentGroup, mainId, TYPE_LABEL, type Skeleton } from "./kit";
import { GAP, outlineId } from "./outline";

export { createComponent, createComponentGroup, type Skeleton };

// Cell size for laying out reference solutions; the kit shapes are all smaller than this.
const W = 184;
const H = 112;
const GAP_X = 96;
const GAP_Y = 40;

// Left-to-right layout by depth from the nodes nothing points at; for reference solutions.
// Labels are bound text, which needs a browser to build; they are on for drawing and off for pure logic and tests.
export function graphToElements(graph: DesignGraph, opts: { labels?: boolean } = {}): Skeleton[] {
  const depth = new Map<string, number>();
  const incoming = new Set(graph.edges.map((e) => e.to));
  const roots = graph.nodes.filter((n) => !incoming.has(n.id)).map((n) => n.id);
  const queue = roots.length ? roots : graph.nodes.slice(0, 1).map((n) => n.id);
  queue.forEach((id) => depth.set(id, 0));
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    for (const e of graph.edges) {
      if (e.from === id && !depth.has(e.to)) {
        depth.set(e.to, depth.get(id)! + 1);
        queue.push(e.to);
      }
    }
  }
  const rowsUsed = new Map<number, number>();
  const out: Skeleton[] = [];
  for (const n of graph.nodes) {
    const d = depth.get(n.id) ?? 0;
    const row = rowsUsed.get(d) ?? 0;
    rowsUsed.set(d, row + 1);
    const group = createComponentGroup(n.type, d * (W + GAP_X), row * (H + GAP_Y), n.id, opts.labels ? (n.label ?? TYPE_LABEL[n.type]) : null);
    // The reference's own profile, params and label replace the defaults on the outline.
    const m = group.find((g) => g.id === mainId(n.id))!;
    m.customData = { sdm: { id: n.id, type: n.type, profile: n.profile, params: n.params, ...(n.label ? { label: n.label } : {}) } };
    out.push(...group);
  }
  const pos = new Map(out.filter((s) => s.id.startsWith("ring_")).map((s) => [s.id, s as unknown as { x: number; y: number; width: number; height: number }]));
  for (const e of graph.edges) {
    const a = pos.get(outlineId(e.from))!;
    const b = pos.get(outlineId(e.to))!;
    const { from: _f, to: _t, id, ...rest } = e;
    out.push({
      id: `ar_${id}`,
      type: "arrow",
      x: a.x + a.width + GAP,
      y: a.y + a.height / 2,
      width: Math.max(b.x - a.x - a.width - 2 * GAP, 1),
      height: b.y + b.height / 2 - a.y - a.height / 2,
      roundness: { type: 2 },
      start: { id: outlineId(e.from) },
      end: { id: outlineId(e.to) },
      customData: { sdm: { id, ...rest } },
    });
  }
  return out;
}

// Entity cards (ADR 0009): one per domain entity, a plain labelled box. The card's data says which
// store keeps the entity and how its relationships are stored; the label is only for people.
export const CARD = { w: 140, h: 44 };
const CARD_GAP = 12;
export const cardId = (entityId: string) => `card_${entityId}`;

export function createEntityCard(entity: { id: string; label: string }, x: number, y: number, data: Omit<SdmEntityData, "id"> = {}, opts: { labels?: boolean } = {}): Skeleton {
  const card: Skeleton = {
    id: cardId(entity.id),
    type: "rectangle",
    x,
    y,
    width: CARD.w,
    height: CARD.h,
    roundness: { type: 3 },
    strokeColor: "#1f2937",
    backgroundColor: "#fff7d6",
    fillStyle: "solid",
    customData: { sdmEntity: { id: entity.id, ...data } },
  };
  if (opts.labels) card.label = { text: entity.label, fontSize: 16, fontFamily: 1, textAlign: "center", verticalAlign: "middle", strokeColor: "#1f2937" };
  return card;
}

// A fresh board's cards, in a row from (x, y), not yet in any store.
export function domainCards(domain: Domain, x: number, y: number, opts: { labels?: boolean } = {}): Skeleton[] {
  return domain.entities.map((e, i) => createEntityCard(e, x + i * (CARD.w + CARD_GAP), y, {}, opts));
}

// A reference solution's board: its design, each store marked with its kind, and a column of entity
// cards under each store's column, in a band below the design so nothing overlaps.
export function modelToElements(graph: DesignGraph, model: DataModel, opts: { labels?: boolean } = {}): Skeleton[] {
  const out = graphToElements(graph, opts);
  const kind = new Map(model.stores.map((s) => [s.id, s.kind]));
  const outlines = out.filter((s) => s.id.startsWith("el_"));
  for (const s of outlines) {
    const sdm = (s.customData as { sdm: Record<string, unknown> }).sdm;
    if (kind.has(String(sdm.id))) sdm.storeKind = kind.get(String(sdm.id));
  }
  const bottom = Math.max(0, ...outlines.map((s) => (s.y as number) + H));
  const storeX = new Map(outlines.map((s) => [String((s.customData as { sdm: { id: string } }).sdm.id), s.x as number]));
  const used = new Map<string, number>();
  const storage = (entityId: string) => Object.fromEntries(model.relationships.filter((r) => r.from === entityId).map((r) => [r.id, r.storage]));
  for (const e of model.entities) {
    const k = used.get(e.store) ?? 0;
    used.set(e.store, k + 1);
    out.push(createEntityCard(e, storeX.get(e.store) ?? 0, bottom + GAP_Y + k * (CARD.h + CARD_GAP), { store: e.store, storage: storage(e.id) }, opts));
  }
  return out;
}

