// Label measurement, collision-free slot placement and coupled camera framing for Scene.
// Every entity label and link midpoint tag is placed at a clear slot with at least LABEL_GAP px
// from every block's projected footprint and top face, from every other label, and from stage chrome.
import { format, levelOf } from "./bind";
import { fitFramed, MIN_W, type AnchoredExtent, type EdgePad } from "./camera";
import { buildTracks, screenBox } from "./geometry";
import { boundsOf, pointAt, type Box, type Pt, type Track } from "./iso";
import { boxesOverlap, entityAnchor, projectAnchor, projectBox } from "./overlay";
import { arrowHead } from "./primitives/link";
import type { Entity, Flow, Link, View } from "./types";

export const LINK_CLEAR = 2; // CSS px between an entity label and any drawn link line
export const LABEL_GAP = 6; // CSS px clearance around blocks, link tags and sibling labels
export const STAGE_EDGE = 6; // minimum CSS px inset from the stage boundary
export const MAX_TAG_WIDTH = 120; // CSS px before long secondary text wraps onto another line
export const MAX_FLAG_WIDTH = 138; // CSS px max width for wrapped flag pills

const EPS = 0.05; // sub-pixel tolerance so exact 6px slot placement is not rejected by float noise

export type SlotName =
  | "above"
  | "above-high"
  | "below-low"
  | "above-start"
  | "above-end"
  | "above-left"
  | "above-right"
  | "below"
  | "below-start"
  | "below-end"
  | "left"
  | "left-top"
  | "left-bottom"
  | "right"
  | "right-top"
  | "right-bottom"
  | "below-left"
  | "below-right";

const SLOTS: { name: SlotName; cost: number }[] = [
  { name: "above", cost: 0 },
  { name: "above-start", cost: 0.5 },
  { name: "above-end", cost: 0.5 },
  { name: "above-left", cost: 1 },
  { name: "above-right", cost: 1 },
  { name: "above-high", cost: 1.5 },
  { name: "below", cost: 2 },
  { name: "below-low", cost: 2.6 },
  { name: "below-start", cost: 2.2 },
  { name: "below-end", cost: 2.2 },
  { name: "left", cost: 3 },
  { name: "right", cost: 3 },
  { name: "left-top", cost: 3.3 },
  { name: "left-bottom", cost: 3.3 },
  { name: "right-top", cost: 3.3 },
  { name: "right-bottom", cost: 3.3 },
  { name: "below-left", cost: 4 },
  { name: "below-right", cost: 4 },
];

export type LinkSpot = { frac: number; dx: number; dy: number; cost: number };

// Midpoint candidates beside a link track: always try offset beside the line first so tags never
// sit on top of packets, held queues or the link stroke itself.
const LINK_SPOTS: LinkSpot[] = [
  { dx: -18, dy: -18 },
  { dx: 18, dy: 18 },
  { dx: 0, dy: -22 },
  { dx: 0, dy: 22 },
  { dx: 22, dy: -16 },
  { dx: -22, dy: 16 },
  { dx: 0, dy: -36 },
  { dx: 0, dy: 36 },
  { dx: -36, dy: 0 },
  { dx: 36, dy: 0 },
  { dx: 0, dy: 0 },
].flatMap((off, ri) =>
  [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8].map((frac, ci) => ({ frac, dx: off.dx, dy: off.dy, cost: ri * 3 + ci })),
);

export type LabelParts = {
  primary: string;
  instancesTag: string | null;
  secondary: string | null;
  isGhost: boolean;
  stacked: boolean;
  utilText: string | null;
  utilBad: boolean;
  flags: { text: string; level: "warn" | "bad"; wrap: boolean }[];
};

// Decide whether secondary text sits inline or drops to a second line so labels stay compact.
// A stage tag fits on one short line under its block's name. Longer notes would grow the label to
// three lines and swamp the block, so they leave the stage for the chips row (offStageTags).
export const TAG_MAX = 18;
export const stageTag = (view: View, id: string): string | null => {
  const t = view.tags[id];
  return t && t.length <= TAG_MAX ? t : null;
};
export function offStageTags(views: View[], entities: Entity[]): { id: string; label: string; text: string }[] {
  const out = new Map<string, { id: string; label: string; text: string }>();
  for (const v of views) {
    for (const [id, text] of Object.entries(v.tags)) {
      const e = entities.find((x) => x.id === id);
      if (!e || !v.show.includes(id) || text.length <= TAG_MAX || out.has(`${id}:${text}`)) continue;
      out.set(`${id}:${text}`, { id, label: e.label, text });
    }
  }
  return [...out.values()];
}

// The instance counts a phone stage leaves off its labels (View.countsOff), shown as notes instead.
export function offStageCounts(views: View[], entities: Entity[]): { id: string; label: string; text: string }[] {
  const out = new Map<string, { id: string; label: string; text: string }>();
  for (const v of views) {
    for (const e of entities) {
      if ((e.instances ?? 1) <= 4 || !v.show.includes(e.id) || v.ghost.includes(e.id)) continue;
      out.set(e.id, { id: `${e.id}-count`, label: e.label, text: `×${e.instances} instances` });
    }
  }
  return [...out.values()];
}

export function describeEntityLabel(e: Entity, view: View): LabelParts {
  const isGhost = view.ghost.includes(e.id);
  const instancesTag = (e.instances ?? 1) > 4 && !isGhost && !view.countsOff ? `×${e.instances}` : null;
  const secondary = isGhost ? "to be designed" : stageTag(view, e.id);
  const primaryLen = e.label.length + (instancesTag ? instancesTag.length + 1 : 0);
  const stacked = secondary !== null && (secondary.length > 10 || primaryLen + secondary.length > 18);
  const util = view.util[e.id];
  const utilText = util !== undefined ? format(util, "pct") : null;
  const utilBad = util !== undefined && levelOf(util) === "bad";
  const flags = view.flags
    .filter((f) => f.at === e.id)
    .map((f) => ({ text: f.text, level: f.level, wrap: f.text.length > 22 }));
  return { primary: e.label, instancesTag, secondary, isGhost, stacked, utilText, utilBad, flags };
}

export function formatFlowTag(f: Flow, links: Link[], reduced: boolean): string {
  if ((f.fanout ?? 1) > 1) {
    const unit = links.find((l) => l.id === f.link)?.ops.includes("read") ? "read" : "post";
    return reduced ? `×${format(f.fanout!, "int")} per ${unit}` : `×${format(f.fanout!, "int")}`;
  }
  return `${format(f.perSecond, "int")}/s`;
}

// Unified list of link midpoint tags (explicit linkTags plus fan-out / reduced-motion flow tags).
export function collectLinkTags(view: View, links: Link[], reduced: boolean): { id: string; linkId: string; text: string; op?: Flow["op"] }[] {
  const seen = new Set<string>();
  const out: { id: string; linkId: string; text: string; op?: Flow["op"] }[] = [];
  if (view.linkTags) {
    for (const [linkId, text] of Object.entries(view.linkTags)) {
      if (!text || seen.has(linkId)) continue;
      const link = links.find((l) => l.id === linkId);
      if (!link || !view.show.includes(link.from) || !view.show.includes(link.to) || !view.links[linkId]) continue;
      seen.add(linkId);
      const flow = view.flows.find((f) => f.link === linkId);
      out.push({ id: `flow:${linkId}`, linkId, text, op: flow?.op });
    }
  }
  for (const f of view.flows) {
    if (!((f.fanout ?? 1) > 1 || (reduced && !f.quiet))) continue;
    if (seen.has(f.link)) continue;
    const link = links.find((l) => l.id === f.link);
    if (!link || !view.show.includes(link.from) || !view.show.includes(link.to)) continue;
    seen.add(f.link);
    out.push({ id: `flow:${f.link}`, linkId: f.link, text: formatFlowTag(f, links, reduced), op: f.op });
  }
  return out;
}

// ---- deterministic text measurement calibrated to scene.css (13px name, 12px tag/pill/flag) ----

function charEm(ch: string, mono: boolean): number {
  if (mono) return 0.62;
  if (ch === " ") return 0.28;
  if ("ilIjtf1.,:;!'|".includes(ch)) return 0.34;
  if ("r()-/".includes(ch)) return 0.42;
  if ("mwMW@%×".includes(ch)) return 0.84;
  if (ch >= "A" && ch <= "Z") return 0.66;
  if (ch >= "0" && ch <= "9") return 0.60;
  return 0.56;
}

// Conservative pixel width estimate calibrated against rendered IBM Plex Sans / JetBrains Mono in WebKit.
export function measureTextWidth(text: string, fontSize: number, mono = false, bold = false): number {
  let em = 0;
  for (const ch of text) em += charEm(ch, mono);
  const weightScale = bold ? 1.04 : 1;
  return Math.ceil(em * fontSize * weightScale * 1.06 + 3);
}

// Word-wrapped text dimensions when constrained to `maxWidth` CSS px.
function measureWrapped(text: string, fontSize: number, lineHeight: number, maxWidth: number, mono = false, bold = false): { w: number; h: number } {
  const full = measureTextWidth(text, fontSize, mono, bold);
  if (full <= maxWidth) return { w: full, h: lineHeight };
  const words = text.split(/\s+/);
  let lines = 1;
  let lineW = 0;
  let widest = 0;
  const spaceW = Math.ceil(fontSize * 0.32);
  for (const word of words) {
    const ww = measureTextWidth(word, fontSize, mono, bold);
    if (lineW > 0 && lineW + spaceW + ww > maxWidth) {
      widest = Math.max(widest, lineW);
      lines++;
      lineW = ww;
    } else {
      lineW = lineW > 0 ? lineW + spaceW + ww : ww;
    }
  }
  widest = Math.max(widest, lineW);
  // CSS max-width wrapped boxes expand to maxWidth once a line break occurs.
  return { w: lines > 1 ? maxWidth : Math.min(maxWidth, widest), h: lines * lineHeight };
}

// Measure an entity's full overlay card (compact status row + name/tag box) in CSS px.
export function measureEntityCard(e: Entity, view: View): { w: number; h: number } {
  const parts = describeEntityLabel(e, view);
  const rows: { w: number; h: number }[] = [];

  const pillBox =
    parts.utilText !== null
      ? { w: 12 + 33 + (parts.utilBad ? 17 : 0) + measureTextWidth(parts.utilText, 12, true, true), h: 20 }
      : null;

  if (parts.flags.length === 1 && pillBox && !parts.flags[0].wrap && parts.flags[0].text.length <= 20) {
    // Merge one short flag into the utilisation pill (`4,395% · 44× over capacity`) so two red pills
    // never stack awkwardly above the block name.
    const combinedText = `${parts.utilText} · ${parts.flags[0].text}`;
    const iconW = parts.utilBad ? 17 : 0;
    const textW = measureTextWidth(combinedText, 12, false, true);
    rows.push({ w: 14 + iconW + textW, h: 22 });
  } else {
    for (const f of parts.flags) {
      const innerMax = f.wrap ? MAX_FLAG_WIDTH - 33 : 400; // 12px warn icon + 5px gap + 16px horizontal padding
      const text = measureWrapped(f.text, 12, 15, innerMax, false, true);
      rows.push({ w: text.w + 33, h: text.h + 6 }); // padding 3px 8px
    }
    if (pillBox) rows.push(pillBox);
  }

  // Name box (.scn-name): 13px 600, padding 3px 7px (=14w, 6h)
  const labelW = measureTextWidth(parts.primary, 13, false, true);
  const instW = parts.instancesTag ? 6 + measureTextWidth(parts.instancesTag, 12, true, false) : 0;
  const line1W = labelW + instW;
  if (parts.secondary === null) {
    rows.push({ w: line1W + 14, h: 22 });
  } else if (parts.stacked) {
    const sec = measureWrapped(parts.secondary, 12, 15, MAX_TAG_WIDTH - 14, !parts.isGhost, false);
    rows.push({ w: Math.max(line1W, sec.w) + 14, h: 16 + 1 + sec.h + 6 });
  } else {
    const secW = measureTextWidth(parts.secondary, 12, !parts.isGhost, false);
    rows.push({ w: line1W + 6 + secW + 14, h: 22 });
  }

  const w = Math.max(...rows.map((r) => r.w));
  const h = rows.reduce((s, r) => s + r.h, 0) + Math.max(0, rows.length - 1) * 5;
  return { w: Math.ceil(w), h: Math.ceil(h) };
}

// Measure a link midpoint flow tag (.scn-flowtag > span): 12px 600 mono, padding 1px 6px.
export function measureFlowTag(text: string): { w: number; h: number } {
  return { w: Math.ceil(measureTextWidth(text, 12, true, true) + 14), h: 20 };
}

// ---- slot geometry -----------------------------------------------------------------------------

// Extra lift for the high/low slots: clears links that leave a hub block's upper or lower faces.
const LIFT = 14;

export function slotBox(block: Box, w: number, h: number, slot: SlotName, gap = LABEL_GAP): Box {
  switch (slot) {
    case "above-high":
      return { x: block.x + block.w / 2 - w / 2, y: block.y - gap - LIFT - h, w, h };
    case "below-low":
      return { x: block.x + block.w / 2 - w / 2, y: block.y + block.h + gap + LIFT, w, h };
    case "above":
      return { x: block.x + block.w / 2 - w / 2, y: block.y - gap - h, w, h };
    case "above-start":
      return { x: block.x, y: block.y - gap - h, w, h };
    case "above-end":
      return { x: block.x + block.w - w, y: block.y - gap - h, w, h };
    case "above-left":
      return { x: block.x + block.w * 0.35 - w, y: block.y - gap - h, w, h };
    case "above-right":
      return { x: block.x + block.w * 0.65, y: block.y - gap - h, w, h };
    case "below":
      return { x: block.x + block.w / 2 - w / 2, y: block.y + block.h + gap, w, h };
    case "below-start":
      return { x: block.x, y: block.y + block.h + gap, w, h };
    case "below-end":
      return { x: block.x + block.w - w, y: block.y + block.h + gap, w, h };
    case "below-left":
      return { x: block.x + block.w * 0.35 - w, y: block.y + block.h + gap, w, h };
    case "below-right":
      return { x: block.x + block.w * 0.65, y: block.y + block.h + gap, w, h };
    case "left":
      return { x: block.x - gap - w, y: block.y + block.h / 2 - h / 2, w, h };
    case "left-top":
      return { x: block.x - gap - w, y: block.y, w, h };
    case "left-bottom":
      return { x: block.x - gap - w, y: block.y + block.h - h, w, h };
    case "right":
      return { x: block.x + block.w + gap, y: block.y + block.h / 2 - h / 2, w, h };
    case "right-top":
      return { x: block.x + block.w + gap, y: block.y, w, h };
    case "right-bottom":
      return { x: block.x + block.w + gap, y: block.y + block.h - h, w, h };
  }
}

// Fixed-pixel camera extent for an entity's label sitting in `slot` around scene-unit box `sb`.
function slotExtent(sb: Box, w: number, h: number, slot: SlotName, gap = LABEL_GAP): AnchoredExtent {
  switch (slot) {
    case "above-high":
      return { sx: sb.x + sb.w / 2, sy: sb.y, left: w / 2, right: w / 2, top: gap + LIFT + h, bottom: 0 };
    case "below-low":
      return { sx: sb.x + sb.w / 2, sy: sb.y + sb.h, left: w / 2, right: w / 2, top: 0, bottom: gap + LIFT + h };
    case "above":
      return { sx: sb.x + sb.w / 2, sy: sb.y, left: w / 2, right: w / 2, top: gap + h, bottom: 0 };
    case "above-start":
      return { sx: sb.x, sy: sb.y, left: 0, right: w, top: gap + h, bottom: 0 };
    case "above-end":
      return { sx: sb.x + sb.w, sy: sb.y, left: w, right: 0, top: gap + h, bottom: 0 };
    case "above-left":
      return { sx: sb.x + sb.w * 0.35, sy: sb.y, left: w, right: 0, top: gap + h, bottom: 0 };
    case "above-right":
      return { sx: sb.x + sb.w * 0.65, sy: sb.y, left: 0, right: w, top: gap + h, bottom: 0 };
    case "below":
      return { sx: sb.x + sb.w / 2, sy: sb.y + sb.h, left: w / 2, right: w / 2, top: 0, bottom: gap + h };
    case "below-start":
      return { sx: sb.x, sy: sb.y + sb.h, left: 0, right: w, top: 0, bottom: gap + h };
    case "below-end":
      return { sx: sb.x + sb.w, sy: sb.y + sb.h, left: w, right: 0, top: 0, bottom: gap + h };
    case "below-left":
      return { sx: sb.x + sb.w * 0.35, sy: sb.y + sb.h, left: w, right: 0, top: 0, bottom: gap + h };
    case "below-right":
      return { sx: sb.x + sb.w * 0.65, sy: sb.y + sb.h, left: 0, right: w, top: 0, bottom: gap + h };
    case "left":
      return { sx: sb.x, sy: sb.y + sb.h / 2, left: gap + w, right: 0, top: h / 2, bottom: h / 2 };
    case "left-top":
      return { sx: sb.x, sy: sb.y, left: gap + w, right: 0, top: 0, bottom: h };
    case "left-bottom":
      return { sx: sb.x, sy: sb.y + sb.h, left: gap + w, right: 0, top: h, bottom: 0 };
    case "right":
      return { sx: sb.x + sb.w, sy: sb.y + sb.h / 2, left: 0, right: gap + w, top: h / 2, bottom: h / 2 };
    case "right-top":
      return { sx: sb.x + sb.w, sy: sb.y, left: 0, right: gap + w, top: 0, bottom: h };
    case "right-bottom":
      return { sx: sb.x + sb.w, sy: sb.y + sb.h, left: 0, right: gap + w, top: h, bottom: 0 };
  }
}

export function linkTagBox(vb: Box, stage: { w: number; h: number }, t: Track, spot: { frac: number; dx?: number; dy: number }, w: number, h: number): Box {
  const [mx, my] = projectAnchor(vb, stage.w, stage.h, pointAt(t, t.length * spot.frac));
  return { x: mx + (spot.dx ?? 0) - w / 2, y: my + spot.dy - h / 2, w, h };
}

const insideStage = (b: Box, stage: { w: number; h: number }, edge: number): boolean =>
  b.x >= edge - EPS && b.y >= edge - EPS && b.x + b.w <= stage.w - edge + EPS && b.y + b.h <= stage.h - edge + EPS;

const intersectsAny = (box: Box, others: Box[], gap: number): boolean =>
  others.some((o) => boxesOverlap(box, o, gap - EPS));

// Liang-Barsky: does segment a -> b pass through box (grown by pad on every side)?
export function segmentHitsBox(a: Pt, b: Pt, box: Box, pad = 0): boolean {
  const x0 = box.x - pad, x1 = box.x + box.w + pad, y0 = box.y - pad, y1 = box.y + box.h + pad;
  const dx = b[0] - a[0], dy = b[1] - a[1];
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, a[0] - x0], [dx, x1 - a[0]], [-dy, a[1] - y0], [dy, y1 - a[1]]] as const) {
    if (Math.abs(p) < 1e-9) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}

export const polylineHitsBox = (pts: Pt[], box: Box, pad = 0): boolean =>
  pts.some((p, i) => i > 0 && segmentHitsBox(pts[i - 1], p, box, pad));

// ---- placement pass ----------------------------------------------------------------------------

export type PlacedLabel = {
  id: string;
  kind: "entity" | "flow";
  box: Box;
  slot: SlotName | "link";
  linkSpot?: { frac: number; dx: number; dy: number };
  marker?: number; // View.markTags: drawn as this number on the shaft
  anchor: Pt; // projected anchor from overlay.ts
  hidden: boolean;
  unplaced: boolean;
};

export type PlacementInput = {
  entities: Entity[];
  links: Link[];
  view: View;
  vb: Box;
  stage: { w: number; h: number };
  focus?: string[];
  reduced?: boolean;
  gap?: number;
  edge?: number;
  byPriority?: boolean; // where not every label fits, keep those of the highest priority; one of 2 or more may cross a link
  allowOverflow?: boolean; // used during camera-fit search so focus labels can pick slots before zoom-out
  measured?: Map<string, { w: number; h: number }>;
  obstacles?: Box[];
  tracks?: Map<string, Track>;
  fixed?: Map<string, PlacedLabel>; // already-placed link markers: kept, and other labels avoid them
};

export type PlacedScene = {
  labels: Map<string, PlacedLabel>;
  blockBoxes: Map<string, Box>;
  unplaced: string[];
};

export function placeLabels(input: PlacementInput): PlacedScene {
  const { entities, links, view, vb, stage, reduced = false, gap = LABEL_GAP, edge = STAGE_EDGE, allowOverflow = false, measured } = input;
  const obstacles = [...(input.obstacles ?? []), ...[...(input.fixed?.values() ?? [])].map((l) => l.box)];
  const focusSet = new Set(input.focus?.length ? input.focus : view.show);
  const byId = new Map(entities.map((e) => [e.id, e]));
  const tracks = input.tracks ?? buildTracks(byId, links, view.show, view.ghost);
  const shown = view.show.map((id) => byId.get(id)).filter((e): e is Entity => !!e);
  const stageRect: Box = { x: 0, y: 0, w: stage.w, h: stage.h };

  // 1. Project every shown entity's block (footprint + top face) and any queued held squares into stage CSS pixels.
  const blockBoxes = new Map<string, Box>();
  const visibleBlocks: Box[] = [];
  for (const e of shown) {
    const b = projectBox(vb, stage.w, stage.h, screenBox(e));
    blockBoxes.set(e.id, b);
    if (allowOverflow || boxesOverlap(b, stageRect, 0)) visibleBlocks.push(b);
  }
  const heldObstacles: Box[] = [];
  for (const [id, n] of Object.entries(view.held)) {
    if (n <= 0) continue;
    const inLink = links.find((l) => l.to === id && view.show.includes(l.from) && view.links[l.id] && view.links[l.id] !== "off");
    const t = inLink && tracks.get(inLink.id);
    if (!t) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < n; k++) {
      const [sx, sy] = pointAt(t, t.length - 6 - k * 9);
      const [px, py] = projectAnchor(vb, stage.w, stage.h, [sx, sy - 0.12 * 28]);
      x0 = Math.min(x0, px - 5); y0 = Math.min(y0, py - 5); x1 = Math.max(x1, px + 5); y1 = Math.max(y1, py + 5);
    }
    const hb: Box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    if (allowOverflow || boxesOverlap(hb, stageRect, 0)) heldObstacles.push(hb);
  }
  // Keep entity labels clear of active incoming arrowheads too.
  const arrowObstacles: Box[] = [];
  for (const l of links) {
    if (!view.links[l.id] || view.links[l.id] === "off" || !view.show.includes(l.from) || !view.show.includes(l.to)) continue;
    const t = tracks.get(l.id);
    if (!t || t.pts.length < 2) continue;
    const ab = projectBox(vb, stage.w, stage.h, boundsOf(arrowHead(t.pts)));
    if (allowOverflow || boxesOverlap(ab, stageRect, 0)) arrowObstacles.push(ab);
  }
  const fixedObstacles = allowOverflow ? [...visibleBlocks, ...heldObstacles] : [...visibleBlocks, ...heldObstacles, ...obstacles];
  // Drawn links in stage pixels: an entity label never sits on a link line.
  // "warn" links draw a deliberately tangled mesh; a label may cross those, at a cost.
  const linkLines: Pt[][] = [];
  const meshLines: Pt[][] = [];
  for (const l of links) {
    if (!view.links[l.id] || !view.show.includes(l.from) || !view.show.includes(l.to)) continue;
    const t = tracks.get(l.id);
    if (t) (view.links[l.id] === "warn" ? meshLines : linkLines).push(t.pts.map((p) => projectAnchor(vb, stage.w, stage.h, p)));
  }
  const hitsLink = (box: Box) => linkLines.some((pts) => polylineHitsBox(pts, box, LINK_CLEAR));
  const hitsMesh = (box: Box) => meshLines.some((pts) => polylineHitsBox(pts, box, LINK_CLEAR));

  // 2. Build candidate lists for every in-frame entity label and active link midpoint tag.
  type Candidate = {
    slot: SlotName | "link";
    linkSpot?: { frac: number; dx: number; dy: number };
    anchor: Pt;
    cost: number;
    box: Box;
  };
  type Item = {
    id: string;
    kind: "entity" | "flow";
    fallbackBox: Box;
    fallbackAnchor: Pt;
    inFocus: boolean;
    priority: number;
    cands: Candidate[];
  };

  const labels = new Map<string, PlacedLabel>();
  const active: Item[] = [];

  for (const e of shown) {
    const block = blockBoxes.get(e.id)!;
    const anchor = projectAnchor(vb, stage.w, stage.h, entityAnchor(e));
    const inFocus = focusSet.has(e.id);
    const cx = block.x + block.w / 2;
    const cy = block.y + block.h / 2;
    const centreInStage = cx >= 0 && cx <= stage.w && cy >= 0 && cy <= stage.h;
    const card = measured?.get(e.id) ?? measureEntityCard(e, view);

    // Hide labels for unfocused entities whose block sits off-stage so clamped labels never float over nothing.
    if (!inFocus && !centreInStage) {
      labels.set(e.id, {
        id: e.id,
        kind: "entity",
        box: slotBox(block, card.w, card.h, "above", gap),
        slot: "above",
        anchor,
        hidden: true,
        unplaced: false,
      });
      continue;
    }

    const cands: Candidate[] = [];
    for (const s of SLOTS) {
      const box = slotBox(block, card.w, card.h, s.name, gap);
      if (!(allowOverflow && inFocus) && !insideStage(box, stage, edge)) continue;
      if (intersectsAny(box, fixedObstacles, gap)) continue;
      const crosses = hitsLink(box);
      if (crosses && !(input.byPriority && (e.priority ?? 0) >= 2)) continue;
      const hitsArrow = intersectsAny(box, arrowObstacles, 2);
      cands.push({ slot: s.name, anchor, cost: s.cost + (hitsArrow ? 80 : 0) + (crosses ? 200 : 0) + (hitsMesh(box) ? 6 : 0), box });
    }
    cands.sort((a, b) => a.cost - b.cost);
    const priority = (e.priority ?? 0) + (inFocus ? 10 : 0);
    active.push({
      id: e.id,
      kind: "entity",
      fallbackBox: slotBox(block, card.w, card.h, "above", gap),
      fallbackAnchor: anchor,
      inFocus,
      priority,
      cands,
    });
  }

  // Active link midpoint tags (explicit linkTags, fan-out tags, and reduced-motion rate tags) join
  // the same solver so entity labels yield a slot whenever doing so keeps a link tag clear.
  for (const tag of collectLinkTags(view, links, reduced)) {
    const link = links.find((l) => l.id === tag.linkId);
    const t = tracks.get(tag.linkId);
    if (!link || !t) continue;
    const { id, text } = tag;
    const pinned = input.fixed?.get(id);
    if (pinned) { labels.set(id, pinned); continue; }
    const card = measured?.get(id) ?? measureFlowTag(text);
    const midPt = projectAnchor(vb, stage.w, stage.h, pointAt(t, t.length * 0.5));
    const linkInFocus = focusSet.has(link.from) && focusSet.has(link.to);
    const midInStage = midPt[0] >= 0 && midPt[0] <= stage.w && midPt[1] >= 0 && midPt[1] <= stage.h;
    const fallbackBox = linkTagBox(vb, stage, t, { frac: 0.5, dx: 0, dy: 0 }, card.w, card.h);

    if (!linkInFocus && !midInStage) {
      labels.set(id, {
        id,
        kind: "flow",
        box: fallbackBox,
        slot: "link",
        linkSpot: { frac: 0.5, dx: 0, dy: 0 },
        anchor: midPt,
        hidden: true,
        unplaced: false,
      });
      continue;
    }

    // A tag sits beside its shaft, never on it: first just clear of the line on either side (the
    // offset follows the link's direction at that point), then the fixed spots. Keep at most 14 valid
    // spots so the joint search stays instantaneous.
    const beside: LinkSpot[] = [];
    [0.5, 0.4, 0.6, 0.3, 0.7].forEach((frac, ci) => {
      const [ax, ay] = projectAnchor(vb, stage.w, stage.h, pointAt(t, Math.max(0, t.length * frac - 2)));
      const [bx, by] = projectAnchor(vb, stage.w, stage.h, pointAt(t, Math.min(t.length, t.length * frac + 2)));
      const len = Math.hypot(bx - ax, by - ay) || 1;
      const [nx, ny] = [-(by - ay) / len, (bx - ax) / len];
      const k = Math.abs(nx) * card.w / 2 + Math.abs(ny) * card.h / 2 + LINK_CLEAR + 4;
      // Farther out too, past a parallel sibling link.
      for (const [far, extra] of [[0, 0], [16, 2], [32, 4]]) {
        for (const side of [1, -1]) beside.push({ frac, dx: nx * (k + far) * side, dy: ny * (k + far) * side, cost: ci + extra + (side < 0 ? 0.5 : 0) });
      }
    });
    const cands: Candidate[] = [];
    for (const spot of [...beside, ...LINK_SPOTS.map((x) => ({ ...x, cost: x.cost + 4 }))]) {
      const box = linkTagBox(vb, stage, t, spot, card.w, card.h);
      if (!(allowOverflow && linkInFocus) && !insideStage(box, stage, edge)) continue;
      if (intersectsAny(box, fixedObstacles, gap)) continue;
      if (hitsLink(box)) continue;
      cands.push({
        slot: "link",
        linkSpot: { frac: spot.frac, dx: spot.dx, dy: spot.dy },
        anchor: projectAnchor(vb, stage.w, stage.h, pointAt(t, t.length * spot.frac)),
        cost: spot.cost * 0.25,
        box,
      });
      if (cands.length >= 14) break;
    }
    active.push({
      id,
      kind: "flow",
      fallbackBox,
      fallbackAnchor: midPt,
      inFocus: linkInFocus,
      priority: 5 + (linkInFocus ? 10 : 0),
      cands,
    });
  }

  // 3. Solve joint placement of entity labels and link tags.
  const solvable = active.filter((a) => a.cands.length > 0);
  const blocked = active.filter((a) => a.cands.length === 0);

  // Order focus items first (most-constrained first), then non-focus items, so focus labels never
  // lose a slot to a peripheral unfocused entity.
  solvable.sort((a, b) => (input.byPriority ? b.priority - a.priority : 0) || Number(b.inFocus) - Number(a.inFocus) || a.cands.length - b.cands.length || b.priority - a.priority);
  const weightOf = (it: Item) => (input.byPriority && it.kind === "entity" ? 100 * 4 ** Math.max(0, it.priority - 10) : it.inFocus ? (it.kind === "entity" ? 120 : 100) : 1);
  const suffixWeight = Array<number>(solvable.length + 1).fill(0);
  for (let i = solvable.length - 1; i >= 0; i--) suffixWeight[i] = suffixWeight[i + 1] + weightOf(solvable[i]);
  const maxWeight = suffixWeight[0];

  let bestAssignment: (Candidate | null)[] | null = null;
  let bestWeight = -1;
  let bestCost = Infinity;
  let visits = 0;
  const MAX_VISITS = 4000;

  const current: (Candidate | null)[] = Array(solvable.length).fill(null);
  const placedBoxes: Box[] = [];

  function search(idx: number, weight: number, cost: number) {
    if (visits >= MAX_VISITS) return;
    visits++;
    const maxPossible = weight + suffixWeight[idx];
    if (maxPossible < bestWeight) return;
    if (maxPossible === bestWeight && cost >= bestCost) return;

    if (idx === solvable.length) {
      if (weight > bestWeight || (weight === bestWeight && cost < bestCost)) {
        bestWeight = weight;
        bestCost = cost;
        bestAssignment = current.slice();
      }
      return;
    }

    const item = solvable[idx];
    const w = weightOf(item);
    let triedAny = false;
    for (const cand of item.cands) {
      if (intersectsAny(cand.box, placedBoxes, gap)) continue;
      triedAny = true;
      current[idx] = cand;
      placedBoxes.push(cand.box);
      search(idx + 1, weight + w, cost + cand.cost);
      placedBoxes.pop();
      current[idx] = null;
      if (bestWeight === maxWeight && bestCost === 0) return;
    }
    if (bestWeight < maxWeight || !triedAny) {
      current[idx] = null;
      search(idx + 1, weight, cost);
    }
  }

  search(0, 0, 0);

  const chosen = bestAssignment ?? Array(solvable.length).fill(null);
  const unplaced: string[] = [];

  solvable.forEach((item, idx) => {
    const pick = chosen[idx];
    if (pick) {
      labels.set(item.id, {
        id: item.id,
        kind: item.kind,
        box: pick.box,
        slot: pick.slot,
        ...(pick.linkSpot ? { linkSpot: pick.linkSpot } : {}),
        anchor: pick.anchor,
        hidden: false,
        unplaced: false,
      });
    } else {
      const shouldHide = !item.inFocus;
      if (!shouldHide) unplaced.push(item.id);
      labels.set(item.id, {
        id: item.id,
        kind: item.kind,
        box: item.fallbackBox,
        slot: item.kind === "flow" ? "link" : "above",
        ...(item.kind === "flow" ? { linkSpot: { frac: 0.5, dx: 0, dy: 0 } } : {}),
        anchor: item.fallbackAnchor,
        hidden: shouldHide,
        unplaced: !shouldHide,
      });
    }
  });

  for (const item of blocked) {
    const shouldHide = !item.inFocus;
    if (!shouldHide) unplaced.push(item.id);
    labels.set(item.id, {
      id: item.id,
      kind: item.kind,
      box: item.fallbackBox,
      slot: item.kind === "flow" ? "link" : "above",
      ...(item.kind === "flow" ? { linkSpot: { frac: 0.5, dx: 0, dy: 0 } } : {}),
      anchor: item.fallbackAnchor,
      hidden: shouldHide,
      unplaced: !shouldHide,
    });
  }

  return { labels, blockBoxes, unplaced };
}

const MARKER = 18;

// Phones (View.markTags): each focus link tag still without a slot becomes a numbered marker on
// its shaft, at the first spot clear of the blocks (a short edge has little room).
function markUnplaced(placed: PlacedScene, links: Link[], tracks: Map<string, Track>, vb: Box, stage: { w: number; h: number }): Map<string, PlacedLabel> {
  const labels = placed.labels;
  const marks = new Map<string, PlacedLabel>();
  const blocks = [...placed.blockBoxes.values()];
  let n = 0;
  for (const l of links) {
    const id = `flow:${l.id}`;
    const item = labels.get(id);
    const t = tracks.get(l.id);
    if (!item || !item.unplaced || !t) continue;
    // Clear of the other markers and of the blocks where the shaft allows; the other labels are
    // placed again around the markers.
    const shown = [...marks.values()].map((x) => x.box);
    const spots = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8].map((f) => {
      const [x, y] = projectAnchor(vb, stage.w, stage.h, pointAt(t, t.length * f));
      return { frac: f, box: { x: x - MARKER / 2, y: y - MARKER / 2, w: MARKER, h: MARKER } };
    });
    const free = spots.filter((p) => !intersectsAny(p.box, shown, 2));
    const { frac, box } = free.find((p) => !intersectsAny(p.box, blocks, 2)) ?? free[0] ?? spots[0];
    marks.set(id, { ...item, box, linkSpot: { frac, dx: 0, dy: 0 }, anchor: [box.x + MARKER / 2, box.y + MARKER / 2], marker: ++n, unplaced: false });
  }
  return marks;
}

// ---- coupled camera framing + label placement --------------------------------------------------

export type FrameInput = {
  entities: Entity[];
  links: Link[];
  view: View;
  focus: string[];
  stage: { w: number; h: number };
  reduced?: boolean;
  gap?: number;
  edge?: number;
  pad?: number | EdgePad;
  minW?: number;
  measured?: Map<string, { w: number; h: number }>;
  obstacles?: Box[];
  tracks?: Map<string, Track>;
  // Frame the blocks alone, as large as they go, then place what labels fit, the highest priority first.
  // For a view that plays: the camera and the labels must not depend on what each label says.
  blocksFirst?: boolean;
};

export type FramedScene = {
  viewBox: Box;
  placed: PlacedScene;
};

// Frame a step so every focus block and placed label fits inside the stage with even padding and
// zero collisions. Iterates placement and viewBox fit until the layout converges (usually 2 passes).
export function frameAndPlace(input: FrameInput): FramedScene {
  const {
    entities,
    links,
    view,
    focus,
    stage,
    reduced = false,
    gap = LABEL_GAP,
    edge = STAGE_EDGE,
    pad = stage.w < 460 || stage.h < 240 ? 10 : 18,
    minW = MIN_W,
    measured,
    obstacles = [],
  } = input;

  const byId = new Map(entities.map((e) => [e.id, e]));
  const tracks = input.tracks ?? buildTracks(byId, links, view.show, view.ghost);
  const focusIds = focus.length ? focus : view.show;
  const focusEntities = focusIds.map((id) => byId.get(id)).filter((e): e is Entity => !!e);
  const framed = focusEntities.length ? focusEntities : entities;

  // Active link intermediate elbows between focus entities so elbows never clip against a pane edge.
  const linkElbowExtents: AnchoredExtent[] = [];
  for (const l of links) {
    if (!view.links[l.id] || !focusIds.includes(l.from) || !focusIds.includes(l.to)) continue;
    const t = tracks.get(l.id);
    if (!t) continue;
    for (const [sx, sy] of t.pts) {
      linkElbowExtents.push({ sx, sy, left: 0, right: 0, top: 0, bottom: 0 });
    }
  }

  const basePad: EdgePad = typeof pad === "number" ? { top: pad, right: pad, bottom: pad, left: pad } : { ...pad };
  // Reserve clearance for top-edge captions (split panes) and bottom-edge toggles (phone "Whole system").
  const framePad: EdgePad = { ...basePad };
  for (const obs of obstacles) {
    if (obs.y < stage.h * 0.25) framePad.top = Math.max(framePad.top, obs.y + obs.h + gap);
    if (obs.y + obs.h > stage.h * 0.75) framePad.bottom = Math.max(framePad.bottom, stage.h - obs.y + gap);
  }

  if (input.blocksFirst) {
    const blocks = framed.flatMap((e): AnchoredExtent[] => {
      const sb = screenBox(e);
      return [[sb.x, sb.y], [sb.x + sb.w, sb.y + sb.h]].map(([sx, sy]) => ({ sx, sy, left: 0, right: 0, top: 0, bottom: 0 }));
    });
    const room = { top: framePad.top + 44, bottom: framePad.bottom + 44, left: framePad.left + 22, right: framePad.right + 22 };
    const viewBox = fitFramed([...linkElbowExtents, ...blocks], stage.w, stage.h, room, minW);
    return { viewBox, placed: placeLabels({ entities, links, view, vb: viewBox, stage, focus: focusIds, reduced, gap, edge, measured, obstacles, tracks, byPriority: true }) };
  }

  // Compute an initial viewBox that already reserves room for each focus entity's measured card above it.
  const initExtents: AnchoredExtent[] = [...linkElbowExtents];
  for (const e of framed) {
    const sb = screenBox(e);
    const card = measured?.get(e.id) ?? measureEntityCard(e, view);
    initExtents.push(
      { sx: sb.x, sy: sb.y, left: 0, right: 0, top: 0, bottom: 0 },
      { sx: sb.x + sb.w, sy: sb.y + sb.h, left: 0, right: 0, top: 0, bottom: 0 },
      slotExtent(sb, card.w, card.h, "above", gap),
    );
  }
  let vb = fitFramed(initExtents, stage.w, stage.h, framePad, minW);
  let placed = placeLabels({ entities, links, view, vb, stage, focus: focusIds, reduced, gap, edge, measured, obstacles, tracks });
  let best: FramedScene = { viewBox: vb, placed };

  const score = (p: PlacedScene) => {
    let cost = p.unplaced.length * 1000;
    for (const l of p.labels.values()) {
      if (l.hidden || l.slot === "link") continue;
      cost += SLOTS.find((s) => s.name === l.slot)?.cost ?? 5;
    }
    return cost;
  };

  for (let pass = 0; pass < 3; pass++) {
    // Allow focus labels to choose slots outside the current stage bounds during framing so
    // fitFramed can zoom/shift to bring those exact slots cleanly inside the stage.
    const trial = placed.unplaced.length > 0
      ? placeLabels({ entities, links, view, vb, stage, focus: focusIds, reduced, gap, edge, allowOverflow: true, measured, obstacles, tracks })
      : placed;

    const extents: AnchoredExtent[] = [...linkElbowExtents];
    for (const e of framed) {
      const sb = screenBox(e);
      extents.push(
        { sx: sb.x, sy: sb.y, left: 0, right: 0, top: 0, bottom: 0 },
        { sx: sb.x + sb.w, sy: sb.y + sb.h, left: 0, right: 0, top: 0, bottom: 0 },
      );
      const label = trial.labels.get(e.id);
      if (label && !label.hidden && label.slot !== "link") {
        extents.push(slotExtent(sb, label.box.w, label.box.h, label.slot, gap));
      }
    }
    // Include active fan-out / reduced-motion tags between focus entities so they never clip.
    for (const l of trial.labels.values()) {
      if (l.kind !== "flow" || l.hidden || !l.linkSpot) continue;
      const linkId = l.id.slice(5);
      const link = links.find((x) => x.id === linkId);
      const t = tracks.get(linkId);
      if (!link || !t || !focusIds.includes(link.from) || !focusIds.includes(link.to)) continue;
      // Phones: a caption wider than ~40% of the stage would zoom the figure out to keep it on
      // screen; it becomes a numbered marker instead, so the blocks keep their size.
      if (view.markTags && l.box.w > stage.w * 0.4) continue;
      const [sx, sy] = pointAt(t, t.length * l.linkSpot.frac);
      extents.push({
        sx,
        sy,
        left: Math.max(0, l.box.w / 2 - l.linkSpot.dx),
        right: Math.max(0, l.box.w / 2 + l.linkSpot.dx),
        top: Math.max(0, l.box.h / 2 - l.linkSpot.dy),
        bottom: Math.max(0, l.box.h / 2 + l.linkSpot.dy),
      });
    }

    const nextVb = fitFramed(extents, stage.w, stage.h, framePad, minW);
    const moved =
      Math.abs(nextVb.x - vb.x) > 0.5 ||
      Math.abs(nextVb.y - vb.y) > 0.5 ||
      Math.abs(nextVb.w - vb.w) > 0.5 ||
      Math.abs(nextVb.h - vb.h) > 0.5;
    if (!moved && placed.unplaced.length === 0) break;

    vb = nextVb;
    placed = placeLabels({ entities, links, view, vb, stage, focus: focusIds, reduced, gap, edge, measured, obstacles, tracks });
    if (score(placed) <= score(best.placed)) best = { viewBox: vb, placed };
  }

  if (view.markTags && best.placed.unplaced.some((id) => id.startsWith("flow:"))) {
    const fixed = markUnplaced(best.placed, links, tracks, best.viewBox, stage);
    return { ...best, placed: placeLabels({ entities, links, view, vb: best.viewBox, stage, focus: focusIds, reduced, gap, edge, measured, obstacles, tracks, fixed }) };
  }
  return best;
}
