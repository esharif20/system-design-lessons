// Label placement and camera framing checks across every step of every chapter scene and the home
// load scene, at desktop (1440) and phone (390) stage sizes.
import { describe, expect, it } from "vitest";
import { ch01 } from "@/content/ddia-1e/ch01/chapter";
import { fanout } from "@/content/ddia-1e/ch01/scenes/fanout";
import { HERO_ENTITIES, HERO_LINKS, heroView } from "@/src/home/heroModel";
import { RPS_RANGE } from "@/src/home/miniSim";
import { bindStep } from "./bind";
import { fitFramed } from "./camera";
import { buildTracks, footprintPad, sizeOf } from "./geometry";
import { project } from "./iso";
import {
  describeEntityLabel,
  frameAndPlace,
  LABEL_GAP,
  measureEntityCard,
  placeLabels,
  STAGE_EDGE,
  type PlacedScene,
} from "./labels";
import { boxesOverlap } from "./overlay";
import { layoutChart } from "./primitives/chart";
import type { Box } from "./iso";
import type { Chart, Entity, Link, StepState, View } from "./types";

// Actual stage dimensions from scene.css and home.css at 1440x900 and 390x844 viewports.
const DESKTOP_STAGE = { w: 648, h: 560 };
const PHONE_STAGE = { w: 358, h: 448 };
const HOME_DESKTOP = { w: 806, h: 554 };
const HOME_PHONE = { w: 358, h: 448 };

const EPS = 0.1;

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

    // 2. Never covers any visible block (footprint or top face), with a 6px gap.
    for (const [blockId, blockBox] of visibleBlocks) {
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
  focusDesktop: string[];
  focusPhone: string[];
  desktopStage: { w: number; h: number };
  phoneStage: { w: number; h: number };
  desktopObstacles: Box[];
  phoneObstacles: Box[];
  checkVerticalFill?: boolean;
};

// Collect every step (and every pane of multi-pane steps) across all ch01 scenes.
function collectChapterCases(): Case[] {
  const out: Case[] = [];
  for (const block of ch01.blocks) {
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
        const paneH = Math.floor((DESKTOP_STAGE.h - (step.panes.length - 1) * 2) / step.panes.length);
        for (const pane of step.panes) {
          // Desktop splits panes vertically with a top-left caption; phone shows one pane under tabs.
          const captionW = Math.ceil(pane.label.length * 8 + 16);
          out.push({
            name: `${block.scene.id}/${step.id}${suffix} [${pane.label}]`,
            entities: block.scene.entities,
            links: block.scene.links,
            view: pane,
            focusDesktop: pane.show,
            focusPhone: pane.show,
            desktopStage: { w: DESKTOP_STAGE.w, h: paneH },
            phoneStage: { w: PHONE_STAGE.w, h: PHONE_STAGE.h - 54 },
            desktopObstacles: [{ x: 14, y: 12, w: captionW, h: 18 }],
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
          focusDesktop: step.camera.focus,
          focusPhone: step.camera.phoneFocus ?? step.camera.focus,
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
      tags: { api: "operable, simple, evolvable" },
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

  it("clips link tracks cleanly to source and target footprint edges", () => {
    const byId = new Map(fanout.entities.map((e) => [e.id, e]));
    const tracks = buildTracks(byId, fanout.links);
    for (const linkId of ["read", "store-read", "store-write", "deliver"]) {
      const link = fanout.links.find((l) => l.id === linkId)!;
      const dst = byId.get(link.to)!;
      const t = tracks.get(linkId)!;
      const end = t.pts[t.pts.length - 1];
      // Inverse of 2:1 dimetric project(x, y, 0) = [(x-y)*28, (x+y)*14]
      const wx = end[0] / 56 + end[1] / 28;
      const wy = end[1] / 28 - end[0] / 56;
      const s = sizeOf(dst);
      const pad = footprintPad(dst);
      // Distance outside the target's footprint rectangle (back-face entry clears tall block height).
      const dx = Math.max(dst.at[0] - pad - wx, 0, wx - (dst.at[0] + s.w + pad));
      const dy = Math.max(dst.at[1] - pad - wy, 0, wy - (dst.at[1] + s.d + pad));
      const dist = Math.hypot(dx, dy);
      expect(dist, `${linkId} arrowhead does not hide inside target`).toBeGreaterThan(0.05);
      expect(dist, `${linkId} arrowhead does not float far from target`).toBeLessThan(Math.max(0.35, s.h * 0.85));
      // Confirm projected end matches track endpoint.
      expect(project(wx, wy)[0]).toBeCloseTo(end[0], 1);
    }
  });
});

describe("every chapter scene step has zero label collisions", () => {
  it.each(chapterCases)("$name at 1440 (desktop)", (c) => {
    const { placed } = frameAndPlace({
      entities: c.entities,
      links: c.links,
      view: c.view,
      focus: c.focusDesktop,
      stage: c.desktopStage,
      obstacles: c.desktopObstacles,
    });
    assertNoCollisions(placed, c.desktopStage, c.focusDesktop, `${c.name} @1440`, c.desktopObstacles);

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
    const { placed } = frameAndPlace({
      entities: c.entities,
      links: c.links,
      view: c.view,
      focus: c.focusPhone,
      stage: c.phoneStage,
      obstacles: c.phoneObstacles,
    });
    assertNoCollisions(placed, c.phoneStage, c.focusPhone, `${c.name} @390`, c.phoneObstacles);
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
for (const block of ch01.blocks) {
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
