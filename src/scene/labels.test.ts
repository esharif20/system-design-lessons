// Label placement and camera framing checks across every step of every chapter scene and the home
// load scene, at desktop (1440) and phone (390) stage sizes.
import { describe, expect, it } from "vitest";
import { CHAPTERS } from "./chapters";
import { fanout } from "@/content/ddia-1e/ch01/scenes/fanout";
import { HERO_ENTITIES, HERO_LINKS, heroView } from "@/src/home/heroModel";
import { RPS_RANGE } from "@/src/home/miniSim";
import { bindStep } from "./bind";
import { fitFramed, phoneFocusOf, phoneView } from "./camera";
import { bodySilhouette, buildTracks, distToSilhouette } from "./geometry";
import {
  describeEntityLabel,
  frameAndPlace,
  LABEL_GAP,
  measureEntityCard,
  placeLabels,
  polylineHitsBox,
  STAGE_EDGE,
  type PlacedScene,
} from "./labels";
import { panesFitStacked } from "./fit";
import { boxesOverlap, projectAnchor } from "./overlay";
import { packetPosition } from "./packets";
import { layoutChart } from "./primitives/chart";
import { arrowHead } from "./primitives/link";
import type { Box, Pt, Track } from "./iso";
import type { Chart, Entity, Link, StepState, View } from "./types";

const SCENE_BLOCKS = Object.values(CHAPTERS).flatMap((c) => c.blocks);

// Actual stage dimensions from scene.css and home.css at 1440x900 and 390x844 viewports.
const DESKTOP_STAGE = { w: 648, h: 560 };
const PHONE_STAGE = { w: 358, h: 448 };
const HOME_DESKTOP = { w: 806, h: 554 };
const HOME_PHONE = { w: 358, h: 448 };

const EPS = 0.1;

function boxGap(a: Box, b: Box): number {
  const dx = Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w));
  const dy = Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h));
  return Math.hypot(dx, dy);
}

function distToPolyline(p: Pt, pts: Pt[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const vx = b[0] - a[0], vy = b[1] - a[1];
    const len2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / len2));
    const d = Math.hypot(p[0] - (a[0] + vx * t), p[1] - (a[1] + vy * t));
    if (d < best) best = d;
  }
  return best;
}

// True if two 2D segments are collinear and overlap over more than 4 scene units.
function segmentsShareStretch(a1: Pt, a2: Pt, b1: Pt, b2: Pt): boolean {
  const ax = a2[0] - a1[0], ay = a2[1] - a1[1];
  const bx = b2[0] - b1[0], by = b2[1] - b1[1];
  const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
  if (la < 1 || lb < 1) return false;
  // Parallel check: sin(angle) < 0.05
  if (Math.abs(ax * by - ay * bx) / (la * lb) > 0.05) return false;
  // Perpendicular distance between lines < 3 scene units
  const ux = ax / la, uy = ay / la;
  const perp = Math.abs((b1[0] - a1[0]) * -uy + (b1[1] - a1[1]) * ux);
  if (perp > 3) return false;
  // Projection overlap along u
  const p1 = (b1[0] - a1[0]) * ux + (b1[1] - a1[1]) * uy;
  const p2 = (b2[0] - a1[0]) * ux + (b2[1] - a1[1]) * uy;
  const ov = Math.min(la, Math.max(p1, p2)) - Math.max(0, Math.min(p1, p2));
  return ov > 4;
}

function tracksShareSegment(a: Track, b: Track): boolean {
  for (let i = 1; i < a.pts.length; i++) {
    for (let j = 1; j < b.pts.length; j++) {
      if (segmentsShareStretch(a.pts[i - 1], a.pts[i], b.pts[j - 1], b.pts[j])) return true;
    }
  }
  return false;
}

// No visible entity label sits on a drawn link line ("off" links render faint, so they count; the
// "warn" links of a deliberately tangled mesh are exempt).
function assertLabelsOffLinks(c: { entities: Entity[]; links: Link[]; view: View }, placed: PlacedScene, vb: Box, stage: { w: number; h: number }, context: string) {
  const tracks = buildTracks(new Map(c.entities.map((e) => [e.id, e])), c.links, c.view.show, c.view.ghost);
  const lines = c.links
    .filter((l) => c.view.links[l.id] && c.view.links[l.id] !== "warn" && c.view.show.includes(l.from) && c.view.show.includes(l.to))
    .map((l) => ({ id: l.id, pts: tracks.get(l.id)!.pts.map((p) => projectAnchor(vb, stage.w, stage.h, p)) }));
  // Link tags too, their own link included: a tag sits beside its shaft. Phone markers sit on it by design.
  for (const label of placed.labels.values()) {
    if (label.hidden || label.marker) continue;
    for (const line of lines) expect(polylineHitsBox(line.pts, label.box), `${context}: label "${label.id}" on link "${line.id}"`).toBe(false);
  }
}

function assertNoCollisions(
  placed: PlacedScene,
  stage: { w: number; h: number },
  focus: string[],
  context: string,
  obstacles: Box[] = [],
) {
  expect(placed.unplaced, `${context}: unplaced labels`).toEqual([]);
  for (const id of focus) {
    const label = placed.labels.get(id);
    expect(label && !label.hidden, `${context}: focus entity "${id}" has a visible label`).toBe(true);
    // Every in-play focus block's silhouette must sit inside the stage frame.
    const blk = placed.blockBoxes.get(id);
    if (blk) {
      expect(blk.x, `${context}: focus block "${id}" left inside stage`).toBeGreaterThanOrEqual(-1);
      expect(blk.y, `${context}: focus block "${id}" top inside stage`).toBeGreaterThanOrEqual(-1);
      expect(blk.x + blk.w, `${context}: focus block "${id}" right inside stage`).toBeLessThanOrEqual(stage.w + 1);
      expect(blk.y + blk.h, `${context}: focus block "${id}" bottom inside stage`).toBeLessThanOrEqual(stage.h + 1);
    }
  }

  const visibleLabels = [...placed.labels.values()].filter((l) => !l.hidden);
  const stageRect: Box = { x: 0, y: 0, w: stage.w, h: stage.h };
  const visibleBlocks = [...placed.blockBoxes.entries()].filter(([, b]) => boxesOverlap(b, stageRect, 0));

  // 0. No two visible blocks ever overlap each other's footprint.
  for (let i = 0; i < visibleBlocks.length; i++) {
    for (let j = i + 1; j < visibleBlocks.length; j++) {
      expect(
        boxesOverlap(visibleBlocks[i][1], visibleBlocks[j][1], 0),
        `${context}: block "${visibleBlocks[i][0]}" overlaps block "${visibleBlocks[j][0]}"`,
      ).toBe(false);
    }
  }

  for (const label of visibleLabels) {
    // 1. Inside stage bounds.
    expect(label.box.x, `${context} ${label.id} left edge`).toBeGreaterThanOrEqual(STAGE_EDGE - EPS);
    expect(label.box.y, `${context} ${label.id} top edge`).toBeGreaterThanOrEqual(STAGE_EDGE - EPS);
    expect(label.box.x + label.box.w, `${context} ${label.id} right edge`).toBeLessThanOrEqual(stage.w - STAGE_EDGE + EPS);
    expect(label.box.y + label.box.h, `${context} ${label.id} bottom edge`).toBeLessThanOrEqual(stage.h - STAGE_EDGE + EPS);

    // 1b. Entity labels stay attached to their own block (never floating far away in empty grid).
    if (label.kind === "entity") {
      const ownBlock = placed.blockBoxes.get(label.id);
      if (ownBlock) {
        expect(boxGap(label.box, ownBlock), `${context}: label "${label.id}" stays attached to its block`).toBeLessThanOrEqual(22);
      }
    }

    // 2. Never covers any visible block (footprint or top face), with a 6px gap. A phone marker sits
    // on its shaft, which on a short edge runs inside the blocks' boxes.
    for (const [blockId, blockBox] of label.marker ? [] : visibleBlocks) {
      expect(
        boxesOverlap(label.box, blockBox, LABEL_GAP - EPS),
        `${context}: label "${label.id}" (${label.slot}) overlaps block "${blockId}"`,
      ).toBe(false);
    }

    // 3. Never covers stage chrome obstacles (pane caption, phone toggle).
    for (const obs of obstacles) {
      expect(
        boxesOverlap(label.box, obs, LABEL_GAP - EPS),
        `${context}: label "${label.id}" overlaps stage chrome`,
      ).toBe(false);
    }
  }

  // 4. Never covers any other visible label or link midpoint tag, with a 6px gap.
  for (let i = 0; i < visibleLabels.length; i++) {
    for (let j = i + 1; j < visibleLabels.length; j++) {
      const a = visibleLabels[i];
      const b = visibleLabels[j];
      expect(
        boxesOverlap(a.box, b.box, LABEL_GAP - EPS),
        `${context}: label "${a.id}" (${a.slot}) overlaps label "${b.id}" (${b.slot})`,
      ).toBe(false);
    }
  }
}

type Case = {
  name: string;
  entities: Entity[];
  links: Link[];
  view: View;
  phoneView: View;
  focusDesktop: string[];
  focusPhone: string[];
  desktopStage: { w: number; h: number };
  phoneStage: { w: number; h: number };
  desktopObstacles: Box[];
  phoneObstacles: Box[];
  checkVerticalFill?: boolean;
};

// Collect every step (and every pane of multi-pane steps) across every chapter's scenes.
function collectChapterCases(): Case[] {
  const out: Case[] = [];
  for (const block of SCENE_BLOCKS) {
    const plain = block.metrics(block.base ?? 1);
    const slid = block.metrics(block.slider ?? 1);
    const series = block.series?.() ?? {};
    const bound: StepState[] = [];
    block.scene.steps.forEach((s, k) => bound.push(bindStep(s, s.control ? slid : plain, bound[k - 1], series)));

    // Also test slider-driven steps at their maximum value so overload flags are covered too.
    const hasControl = block.scene.steps.some((s) => s.control);
    const maxBound: StepState[] = [];
    if (hasControl) {
      const ctrl = block.scene.steps.find((s) => s.control)!.control!;
      const maxed = block.metrics(ctrl.max);
      block.scene.steps.forEach((s, k) => maxBound.push(bindStep(s, s.control ? maxed : plain, maxBound[k - 1], series)));
    }

    const emitStep = (step: StepState, suffix = "") => {
      if (step.chart) return; // chart steps render ChartView, not Scene
      if (step.panes && step.panes.length > 0) {
        // Panes stack only when every pane keeps readable blocks (fit.ts); otherwise tabs, one at a time.
        const stacked = panesFitStacked(step, block.scene.entities, block.scene.links);
        const paneH = stacked ? Math.floor((DESKTOP_STAGE.h - (step.panes.length - 1) * 2) / step.panes.length) : DESKTOP_STAGE.h - 54;
        for (const pane of step.panes) {
          // Desktop splits panes vertically with a top-left caption; phone shows one pane under tabs.
          const captionW = Math.ceil(pane.label.length * 8 + 16);
          out.push({
            name: `${block.scene.id}/${step.id}${suffix} [${pane.label}]`,
            entities: block.scene.entities,
            links: block.scene.links,
            view: pane,
            phoneView: { ...pane, countsOff: true },
            focusDesktop: pane.show,
            focusPhone: pane.phoneFocus ?? pane.show,
            desktopStage: { w: DESKTOP_STAGE.w, h: paneH },
            phoneStage: { w: PHONE_STAGE.w, h: PHONE_STAGE.h - 54 },
            desktopObstacles: stacked ? [{ x: 14, y: 12, w: captionW, h: 18 }] : [],
            phoneObstacles: [],
          });
        }
      } else {
        const hasPhoneFocus = !!step.camera.phoneFocus?.length;
        out.push({
          name: `${block.scene.id}/${step.id}${suffix}`,
          entities: block.scene.entities,
          links: block.scene.links,
          view: step,
          phoneView: phoneView(step, block.scene.entities),
          focusDesktop: step.camera.focus,
          focusPhone: phoneFocusOf(step, block.scene.entities),
          desktopStage: DESKTOP_STAGE,
          phoneStage: PHONE_STAGE,
          desktopObstacles: [],
          phoneObstacles: hasPhoneFocus ? [{ x: PHONE_STAGE.w - 132, y: PHONE_STAGE.h - 46, w: 122, h: 36 }] : [],
          checkVerticalFill: step.show.length >= 4,
        });
      }
    };

    for (const step of bound) emitStep(step);
    for (const step of maxBound) {
      if (step.control) emitStep(step, " (max slider)");
    }
  }
  return out;
}

const chapterCases = collectChapterCases();

describe("label placement primitives", () => {
  it("stacks long secondary text onto a second line instead of widening the label", () => {
    const e: Entity = { id: "api", kind: "app_server", at: [0, 0], label: "API" };
    const view: View = {
      show: ["api"],
      ghost: [],
      links: {},
      flows: [],
      util: {},
      flags: [],
      held: {},
      tags: { api: "patched, back soon" },
    };
    const parts = describeEntityLabel(e, view);
    expect(parts.stacked).toBe(true);
    const card = measureEntityCard(e, view);
    expect(card.w).toBeLessThanOrEqual(176);
    expect(card.h).toBeGreaterThan(34);
  });

  it("moves a label off its default above slot when another block sits overhead", () => {
    const entities: Entity[] = [
      { id: "top", kind: "app_server", at: [2, 0], label: "Top" },
      { id: "low", kind: "database", at: [5.8, 3.8], label: "Lower" },
    ];
    const view: View = { show: ["top", "low"], ghost: [], links: {}, flows: [], util: {}, flags: [], held: {}, tags: {} };
    const { placed } = frameAndPlace({ entities, links: [], view, focus: ["top", "low"], stage: DESKTOP_STAGE });
    assertNoCollisions(placed, DESKTOP_STAGE, ["top", "low"], "overhead block");
    expect(placed.labels.get("low")?.slot).not.toBe("above");
  });

  it("frames content with symmetric padding on both axes", () => {
    const vb = fitFramed(
      [
        { sx: 0, sy: 0, left: 20, right: 0, top: 40, bottom: 0 },
        { sx: 400, sy: 240, left: 0, right: 20, top: 0, bottom: 10 },
      ],
      648,
      560,
      18,
    );
    const k = 648 / vb.w;
    const leftEdge = (0 - vb.x) * k - 20;
    const rightEdge = 648 - ((400 - vb.x) * k + 20);
    const topEdge = (0 - vb.y) * k - 40;
    const bottomEdge = 560 - ((240 - vb.y) * k + 10);
    expect(leftEdge).toBeCloseTo(rightEdge, 1);
    expect(topEdge).toBeCloseTo(bottomEdge, 1);
    expect(Math.min(leftEdge, topEdge)).toBeCloseTo(18, 1);
  });

  it("keeps link midpoint tags clear of blocks and entity labels", () => {
    const entities: Entity[] = [
      { id: "a", kind: "app_server", at: [0, 2], label: "API" },
      { id: "b", kind: "database", at: [6, 2], label: "Store" },
    ];
    const links: Link[] = [{ id: "ab", from: "a", to: "b", ops: ["read"] }];
    const view: View = {
      show: ["a", "b"],
      ghost: [],
      links: { ab: "active" },
      flows: [{ link: "ab", op: "fanout", perSecond: 5820, fanout: 75 }],
      util: {},
      flags: [],
      held: {},
      tags: {},
    };
    const { viewBox } = frameAndPlace({ entities, links, view, focus: ["a", "b"], stage: DESKTOP_STAGE });
    const placed = placeLabels({ entities, links, view, vb: viewBox, stage: DESKTOP_STAGE });
    assertNoCollisions(placed, DESKTOP_STAGE, ["a", "b"], "link tag");
    expect(placed.labels.get("flow:ab")?.hidden).toBe(false);
  });

  it("clips link tracks cleanly to source and target visible faces in scenes and hero", () => {
    const checkScene = (entities: Entity[], links: Link[], ids: string[], label: string) => {
      const byId = new Map(entities.map((e) => [e.id, e]));
      const tracks = buildTracks(byId, links);
      for (const linkId of ids) {
        const link = links.find((l) => l.id === linkId)!;
        const src = byId.get(link.from)!;
        const dst = byId.get(link.to)!;
        const t = tracks.get(linkId)!;
        const startDist = distToSilhouette(t.pts[0], bodySilhouette(src));
        const endDist = distToSilhouette(t.pts[t.pts.length - 1], bodySilhouette(dst));
        expect(startDist, `${label}:${linkId} starts outside source face`).toBeGreaterThanOrEqual(3);
        expect(startDist, `${label}:${linkId} starts close to source face`).toBeLessThanOrEqual(8);
        expect(endDist, `${label}:${linkId} arrowhead stays outside target face`).toBeGreaterThanOrEqual(4);
        expect(endDist, `${label}:${linkId} arrowhead meets target face cleanly`).toBeLessThanOrEqual(9);
      }
    };
    checkScene(fanout.entities, fanout.links, ["read", "post", "celeb", "store-read", "store-write", "cache-read", "cache-write"], "fanout");
    checkScene(HERO_ENTITIES, HERO_LINKS, ["e1", "e2", "e3"], "hero");
  });

  it("keeps rendered packets on their drawn track polyline and stops before the arrowhead", () => {
    const byId = new Map(fanout.entities.map((e) => [e.id, e]));
    const tracks = buildTracks(byId, fanout.links);
    for (const linkId of ["read", "post", "celeb", "store-read", "cache-write"]) {
      const t = tracks.get(linkId)!;
      // Single-stream packets stay within 2 scene units of the track and retire before the arrowhead.
      for (let d = 3; d < t.length - 13; d += 8) {
        const p = packetPosition(t, d, 0, 1);
        expect(p).not.toBeNull();
        expect(distToPolyline([p!.x, p!.y], t.pts), `${linkId} single packet on track`).toBeLessThanOrEqual(2);
      }
      expect(packetPosition(t, t.length - 12, 0, 1), `${linkId} retires before arrowhead`).toBeNull();
      // Fan-out burst packets stay tightly fanned perpendicular to their drawn track (<= 10 scene units).
      for (let copy = 0; copy < 4; copy++) {
        for (let d = 3; d < t.length - 13; d += 12) {
          const p = packetPosition(t, d, copy, 4);
          expect(p).not.toBeNull();
          expect(distToPolyline([p!.x, p!.y], t.pts), `${linkId} fanout copy ${copy} tight to track`).toBeLessThanOrEqual(10);
        }
      }
      // Arrowhead tip stays at track end, never overlapping packets.
      const head = arrowHead(t.pts);
      expect(head[0][0]).toBeCloseTo(t.pts[t.pts.length - 1][0], 1);
    }
  });

  it("prevents active links from sharing a segment or taking hook detours in fan-out and hero", () => {
    const checkTopology = (entities: Entity[], links: Link[], visible: string[], activeIds: string[], label: string) => {
      const byId = new Map(entities.map((e) => [e.id, e]));
      const tracks = buildTracks(byId, links, visible);
      const active = activeIds.map((id) => ({ id, t: tracks.get(id)! })).filter((x) => !!x.t);
      for (const { id, t } of active) {
        const a = t.pts[0], b = t.pts[t.pts.length - 1];
        const straight = Math.hypot(b[0] - a[0], b[1] - a[1]);
        expect(t.length, `${label}:${id} has no hook detour`).toBeLessThanOrEqual(straight * 1.45 + 1);
      }
      for (let i = 0; i < active.length; i++) {
        for (let j = i + 1; j < active.length; j++) {
          expect(
            tracksShareSegment(active[i].t, active[j].t),
            `${label}: links "${active[i].id}" and "${active[j].id}" share a segment`,
          ).toBe(false);
        }
      }
    };
    checkTopology(fanout.entities, fanout.links, ["readers", "author", "celebrity", "api", "store", "cache"], ["read", "post", "celeb", "store-write", "merge", "cache-read", "cache-write"], "fanout/hybrid");
    checkTopology(fanout.entities, fanout.links, ["readers", "author", "celebrity", "api", "cache"], ["read", "post", "celeb", "cache-read", "cache-write"], "fanout/celebrity");
    checkTopology(HERO_ENTITIES, HERO_LINKS, HERO_ENTITIES.map((e) => e.id), ["e1", "e2", "e3"], "hero");
  });
});

describe("every chapter scene step has zero label collisions", () => {
  it.each(chapterCases)("$name at 1440 (desktop)", (c) => {
    const { placed, viewBox } = frameAndPlace({
      entities: c.entities,
      links: c.links,
      view: c.view,
      focus: c.focusDesktop,
      stage: c.desktopStage,
      obstacles: c.desktopObstacles,
    });
    assertNoCollisions(placed, c.desktopStage, c.focusDesktop, `${c.name} @1440`, c.desktopObstacles);
    assertLabelsOffLinks(c, placed, viewBox, c.desktopStage, `${c.name} @1440`);

    // Check vertical framing: no multi-block scene leaves large empty bands at desktop.
    if (c.checkVerticalFill) {
      const boxes: Box[] = [
        ...[...placed.blockBoxes.values()].filter((b) => boxesOverlap(b, { x: 0, y: 0, w: c.desktopStage.w, h: c.desktopStage.h }, 0)),
        ...[...placed.labels.values()].filter((l) => !l.hidden).map((l) => l.box),
      ];
      const minX = Math.min(...boxes.map((b) => b.x));
      const maxX = Math.max(...boxes.map((b) => b.x + b.w));
      const minY = Math.min(...boxes.map((b) => b.y));
      const maxY = Math.max(...boxes.map((b) => b.y + b.h));
      const usedX = (maxX - minX) / c.desktopStage.w;
      const usedY = (maxY - minY) / c.desktopStage.h;
      expect(Math.max(usedX, usedY), `${c.name} @1440 limiting-axis fill ratio`).toBeGreaterThanOrEqual(0.8);
      expect(usedY, `${c.name} @1440 vertical fill ratio`).toBeGreaterThanOrEqual(0.54);
    }
  });

  it.each(chapterCases)("$name at 390 (phone)", (c) => {
    const { placed, viewBox } = frameAndPlace({
      entities: c.entities,
      links: c.links,
      view: c.phoneView,
      focus: c.focusPhone,
      stage: c.phoneStage,
      obstacles: c.phoneObstacles,
    });
    assertNoCollisions(placed, c.phoneStage, c.focusPhone, `${c.name} @390`, c.phoneObstacles);
    assertLabelsOffLinks({ ...c, view: c.phoneView }, placed, viewBox, c.phoneStage, `${c.name} @390`);
  });
});

describe("home load scene has zero label collisions", () => {
  const loads = [RPS_RANGE.min, RPS_RANGE.start, RPS_RANGE.max];

  it.each(loads)("at %i req/s on 1440 (desktop) and 390 (phone)", (rps) => {
    const view = heroView(rps);
    const desk = frameAndPlace({
      entities: HERO_ENTITIES,
      links: HERO_LINKS,
      view,
      focus: view.show,
      stage: HOME_DESKTOP,
    });
    assertNoCollisions(desk.placed, HOME_DESKTOP, view.show, `home @${rps} rps 1440`);

    const phone = frameAndPlace({
      entities: HERO_ENTITIES,
      links: HERO_LINKS,
      view,
      focus: view.show,
      stage: HOME_PHONE,
    });
    assertNoCollisions(phone.placed, HOME_PHONE, view.show, `home @${rps} rps 390`);
  });
});

// Chart steps (latency spread, percentiles, tail, slo, queue): marker labels never overprint bars,
// sibling marker labels or other marker lines at 1440 or 390.
const chartCases: { name: string; chart: Chart }[] = [];
for (const block of SCENE_BLOCKS) {
  const plain = block.metrics(block.base ?? 1);
  const series = block.series?.() ?? {};
  const bound: StepState[] = [];
  block.scene.steps.forEach((s, k) => bound.push(bindStep(s, plain, bound[k - 1], series)));
  for (const step of bound) {
    if (step.chart) chartCases.push({ name: `${block.scene.id}/${step.id}`, chart: step.chart });
  }
}

describe("every chart step keeps marker labels clear of bars and sibling labels", () => {
  it.each(chartCases)("$name at 1440 (desktop) and 390 (phone)", ({ name, chart }) => {
    for (const [tag, stage] of [["1440", DESKTOP_STAGE], ["390", PHONE_STAGE]] as const) {
      const layout = layoutChart(chart, stage.w, stage.h);
      const allLabels = [...layout.marks.map((m) => ({ id: m.label, box: m.box })), ...(layout.overflow ? [{ id: "overflow", box: layout.overflow.box }] : [])];

      for (const lbl of allLabels) {
        expect(lbl.box.x, `${name}@${tag} ${lbl.id} left`).toBeGreaterThanOrEqual(0);
        expect(lbl.box.x + lbl.box.w, `${name}@${tag} ${lbl.id} right`).toBeLessThanOrEqual(stage.w);
        expect(lbl.box.y, `${name}@${tag} ${lbl.id} top`).toBeGreaterThanOrEqual(0);
        expect(lbl.box.y + lbl.box.h, `${name}@${tag} ${lbl.id} bottom`).toBeLessThanOrEqual(stage.h);
        for (const bar of layout.bars) {
          expect(boxesOverlap(lbl.box, bar, 2.5), `${name}@${tag} ${lbl.id} overlaps a bar`).toBe(false);
        }
      }

      for (let i = 0; i < allLabels.length; i++) {
        for (let j = i + 1; j < allLabels.length; j++) {
          expect(
            boxesOverlap(allLabels[i].box, allLabels[j].box, 4),
            `${name}@${tag} ${allLabels[i].id} overlaps ${allLabels[j].id}`,
          ).toBe(false);
        }
      }

      if (layout.kind === "bars") {
        for (let i = 0; i < layout.marks.length; i++) {
          for (let j = 0; j < layout.marks.length; j++) {
            if (i === j) continue;
            const ly = layout.marks[j].linePos;
            const b = layout.marks[i].box;
            const cut = ly >= b.y - 1 && ly <= b.y + b.h + 1;
            expect(cut, `${name}@${tag} ${layout.marks[i].label} cut by ${layout.marks[j].label} line`).toBe(false);
          }
        }
      } else {
        for (let i = 0; i < layout.marks.length; i++) {
          for (let j = 0; j < layout.marks.length; j++) {
            if (i === j) continue;
            const lx = layout.marks[j].linePos;
            const lineTop = layout.marks[j].box.y + layout.marks[j].box.h - 2;
            const b = layout.marks[i].box;
            const cut = lx >= b.x - 1 && lx <= b.x + b.w + 1 && b.y + b.h >= lineTop;
            expect(cut, `${name}@${tag} ${layout.marks[i].label} cut by ${layout.marks[j].label} line`).toBe(false);
          }
        }
      }
    }
  });
});
