// Every block on every chapter 1 stage renders at least MIN_BLOCK_PX wide: stacked panes where they
// fit, else one pane at a time under the segmented control, and every single-stage step.
import { describe, expect, it } from "vitest";
import { CHAPTERS } from "./chapters";
import { bindStep } from "./bind";
import { phoneFocusOf, phoneView } from "./camera";
import { DESKTOP_STAGE, MIN_BLOCK_PX, minBlockPx, nextMeasured, panesFitStacked, PHONE_STAGE, stackedPaneStage, TABS_H } from "./fit";
import type { StepState } from "./types";

const SCENE_BLOCKS = Object.values(CHAPTERS).flatMap((c) => c.blocks);

type Case = { name: string; px: () => number; min: number };

function cases(): Case[] {
  const out: Case[] = [];
  for (const block of SCENE_BLOCKS) {
    const { entities, links } = block.scene;
    const plain = block.metrics(block.base ?? 1), slid = block.metrics(block.slider ?? 1), series = block.series?.() ?? {};
    const bound: StepState[] = [];
    block.scene.steps.forEach((s, k) => bound.push(bindStep(s, s.control ? slid : plain, bound[k - 1], series)));
    for (const step of bound) {
      if (step.chart) continue;
      const name = `${block.scene.id}/${step.id}`;
      if (step.panes?.length) {
        const stacked = panesFitStacked(step, entities, links);
        const desk = stacked ? stackedPaneStage(step.panes.length) : { w: DESKTOP_STAGE.w, h: DESKTOP_STAGE.h - TABS_H };
        for (const p of step.panes) {
          out.push({ name: `${name} [${p.label}] at 1440 (${stacked ? "stacked" : "tabs"})`, min: MIN_BLOCK_PX.desktop, px: () => minBlockPx(entities, links, p, p.show, desk) });
          out.push({ name: `${name} [${p.label}] at 390`, min: MIN_BLOCK_PX.phone, px: () => minBlockPx(entities, links, p, p.phoneFocus ?? p.show, { w: PHONE_STAGE.w, h: PHONE_STAGE.h - TABS_H }) });
        }
      } else {
        out.push({ name: `${name} at 1440`, min: MIN_BLOCK_PX.desktop, px: () => minBlockPx(entities, links, step, step.camera.focus, DESKTOP_STAGE) });
        out.push({ name: `${name} at 390`, min: MIN_BLOCK_PX.phone, px: () => minBlockPx(entities, links, phoneView(step, entities), phoneFocusOf(step, entities), PHONE_STAGE) });
      }
    }
  }
  return out;
}

describe("blocks render large enough to read", () => {
  it.each(cases())("$name", ({ px, min }) => {
    expect(Math.round(px())).toBeGreaterThanOrEqual(min);
  });
});

describe("nextMeasured", () => {
  const tag = { w: 34, h: 21 }, card = { w: 93, h: 37 };
  it("keeps a tag's measured size while it shows as a marker, so placement does not flip it back", () => {
    const prev = new Map([["users", card], ["flow:a-u", tag]]);
    expect(nextMeasured(prev, new Map([["users", card]]), ["flow:a-u"])).toBe(prev);
  });
  it("returns the same map for sub-pixel changes and a new one for real changes", () => {
    const prev = new Map([["users", card]]);
    expect(nextMeasured(prev, new Map([["users", { w: 93.6, h: 37 }]]), [])).toBe(prev);
    expect(nextMeasured(prev, new Map([["users", { w: 120, h: 37 }]]), []).get("users")).toEqual({ w: 120, h: 37 });
    expect(nextMeasured(prev, new Map(), []).size).toBe(0);
  });
});
