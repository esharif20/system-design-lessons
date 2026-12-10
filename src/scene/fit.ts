// How large a step's blocks render on a given stage. A block narrower than MIN_BLOCK_PX reads as a dot
// under full-size labels, so a multi-pane step stacks its panes only when every pane keeps its blocks
// at least that wide; otherwise the panes become a segmented control, one pane on the full stage.
import { topFacePoly } from "./geometry";
import { boundsOf } from "./iso";
import { frameAndPlace } from "./labels";
import type { Entity, Link, Pane, StepState, View } from "./types";

export const MIN_BLOCK_PX = { desktop: 56, phone: 40 } as const;

// Stage sizes the checks use (scene.css at 1440x900 and 390x844, as in labels.test.ts).
export const DESKTOP_STAGE = { w: 648, h: 560 };
export const PHONE_STAGE = { w: 358, h: 448 };
export const TABS_H = 54; // the segmented control's row above a single pane
export const PANE_GAP = 2;

const PEOPLE = new Set(["crowd", "author", "followers"]);

// Narrowest rendered top face, in stage pixels, among the view's non-people blocks.
export function minBlockPx(entities: Entity[], links: Link[], view: View, focus: string[], stage: { w: number; h: number }): number {
  const { viewBox } = frameAndPlace({ entities, links, view, focus, stage });
  const scale = stage.w / viewBox.w;
  let min = Infinity;
  for (const id of view.show) {
    const e = entities.find((x) => x.id === id);
    if (!e || PEOPLE.has(e.kind)) continue;
    min = Math.min(min, boundsOf(topFacePoly(e)).w * scale);
  }
  return min;
}

export const stackedPaneStage = (n: number) => ({ w: DESKTOP_STAGE.w, h: Math.floor((DESKTOP_STAGE.h - (n - 1) * PANE_GAP) / n) });

// True when every pane, stacked on the desktop stage, keeps its blocks at least MIN_BLOCK_PX wide.
export function panesFitStacked(step: Pick<StepState, "panes">, entities: Entity[], links: Link[]): boolean {
  const panes: Pane[] = step.panes ?? [];
  if (!panes.length) return false;
  const stage = stackedPaneStage(panes.length);
  return panes.every((p) => minBlockPx(entities, links, p, p.show, stage) >= MIN_BLOCK_PX.desktop);
}

type Size = { w: number; h: number };

// The label sizes placement should use after a measuring pass. A tag shown as a phone marker keeps the
// size it last measured as a tag: dropping it lets placement fall back to its smaller estimate, the tag
// fits again, renders, measures too wide, and turns back into a marker, every render (GH-54 item 1).
// Returns prev itself when nothing moved by more than a pixel, so the state setter bails out.
export function nextMeasured(prev: Map<string, Size>, seen: Map<string, Size>, markers: Iterable<string>): Map<string, Size> {
  const next = new Map(seen);
  for (const id of markers) {
    const p = prev.get(id);
    if (p && !next.has(id)) next.set(id, p);
  }
  if (next.size !== prev.size) return next;
  for (const [id, s] of next) {
    const p = prev.get(id);
    if (!p || Math.abs(p.w - s.w) > 1 || Math.abs(p.h - s.h) > 1) return next;
  }
  return prev;
}
