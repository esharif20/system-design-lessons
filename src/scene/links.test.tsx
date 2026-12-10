// @vitest-environment jsdom
// Link drawing checks across every chapter 1 step and pane: arrows into dashed ghost blocks land on
// the outline, and every link draws one arrowhead on a leg long enough to hold it.
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CHAPTERS } from "./chapters";
import { bindStep } from "./bind";
import { bodySilhouette, buildTracks, distToSilhouette, finalLeg } from "./geometry";
import { LinkPath } from "./primitives/link";
import type { Entity, Link, StepState, View } from "./types";

const SCENE_BLOCKS = Object.values(CHAPTERS).flatMap((c) => c.blocks);

type Case = { name: string; entities: Entity[]; links: Link[]; view: View; focus: string[] };

function cases(): Case[] {
  const out: Case[] = [];
  for (const block of SCENE_BLOCKS) {
    const plain = block.metrics(block.base ?? 1);
    const slid = block.metrics(block.slider ?? 1);
    const series = block.series?.() ?? {};
    const bound: StepState[] = [];
    block.scene.steps.forEach((s, k) => bound.push(bindStep(s, s.control ? slid : plain, bound[k - 1], series)));
    for (const step of bound) {
      if (step.chart) continue;
      const base = { entities: block.scene.entities, links: block.scene.links };
      if (step.panes?.length) {
        for (const p of step.panes) out.push({ ...base, name: `${block.scene.id}/${step.id} [${p.label}]`, view: p, focus: p.show });
      } else {
        out.push({ ...base, name: `${block.scene.id}/${step.id}`, view: step, focus: step.camera.focus });
      }
    }
  }
  return out;
}

const all = cases();
// Every link the stage draws, "off" ones included (they render faint).
const drawn = (c: Case) =>
  c.links.filter((l) => c.view.links[l.id] && c.view.show.includes(l.from) && c.view.show.includes(l.to));

describe("links into ghost blocks", () => {
  const ghostCases = all.filter((c) => c.view.ghost.length && drawn(c).some((l) => c.view.ghost.includes(l.to)));

  it("covers every ghost block the chapter draws", () => {
    const ghosts = new Set(ghostCases.flatMap((c) => c.view.ghost));
    expect([...ghosts].sort()).toEqual(expect.arrayContaining(["api", "backup"]));
  });

  it.each(ghostCases)("$name: the tip lies on the ghost outline and points into it", (c) => {
    const byId = new Map(c.entities.map((e) => [e.id, e]));
    const tracks = buildTracks(byId, c.links, c.view.show, c.view.ghost);
    for (const l of drawn(c).filter((x) => c.view.ghost.includes(x.to))) {
      const t = tracks.get(l.id)!;
      const hull = bodySilhouette(byId.get(l.to)!, true);
      const tip = t.pts[t.pts.length - 1], prev = t.pts[t.pts.length - 2];
      expect(Math.abs(distToSilhouette(tip, hull)), `${l.id} tip on outline`).toBeLessThanOrEqual(2);
      const len = Math.hypot(tip[0] - prev[0], tip[1] - prev[1]);
      const ahead: [number, number] = [tip[0] + ((tip[0] - prev[0]) / len) * 4, tip[1] + ((tip[1] - prev[1]) / len) * 4];
      expect(distToSilhouette(ahead, hull), `${l.id} points into the ghost`).toBeLessThan(0);
    }
  });
});

describe("arrowheads", () => {
  it.each(all)("$name: every drawn link ends on a leg longer than its arrowhead", (c) => {
    const byId = new Map(c.entities.map((e) => [e.id, e]));
    const tracks = buildTracks(byId, c.links, c.view.show, c.view.ghost);
    for (const l of drawn(c)) expect(finalLeg(tracks.get(l.id)!), `${l.id} final leg`).toBeGreaterThanOrEqual(14);
  });

  it("draws exactly one arrowhead path per link", () => {
    const t = { pts: [[0, 0], [40, 20], [40, 60]] as [number, number][], cum: [0, 44.7, 84.7], length: 84.7 };
    for (const style of ["active", "idle", "async", "warn", "cut"] as const) {
      const { container, unmount } = render(<svg><LinkPath track={t} style={style} /></svg>);
      const filled = [...container.querySelectorAll("path")].filter((p) => p.getAttribute("fill") && p.getAttribute("fill") !== "none");
      expect(filled, style).toHaveLength(1);
      unmount();
    }
  });
});

// Two collinear segments within 3 units of each other that overlap for more than 4 units read as one
// merged link.
function shareStretch(a1: number[], a2: number[], b1: number[], b2: number[]): boolean {
  const ax = a2[0] - a1[0], ay = a2[1] - a1[1], bx = b2[0] - b1[0], by = b2[1] - b1[1];
  const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
  if (la < 1 || lb < 1 || Math.abs(ax * by - ay * bx) / (la * lb) > 0.05) return false;
  const ux = ax / la, uy = ay / la;
  if (Math.abs((b1[0] - a1[0]) * -uy + (b1[1] - a1[1]) * ux) > 3) return false;
  const p1 = (b1[0] - a1[0]) * ux + (b1[1] - a1[1]) * uy, p2 = (b2[0] - a1[0]) * ux + (b2[1] - a1[1]) * uy;
  return Math.min(la, Math.max(p1, p2)) - Math.max(0, Math.min(p1, p2)) > 4;
}

describe("links never merge", () => {
  it.each(all)("$name: no two drawn links share a segment", (c) => {
    const byId = new Map(c.entities.map((e) => [e.id, e]));
    const tracks = buildTracks(byId, c.links, c.view.show, c.view.ghost);
    const ls = drawn(c).map((l) => ({ id: l.id, pts: tracks.get(l.id)!.pts }));
    for (let i = 0; i < ls.length; i++) {
      for (let j = i + 1; j < ls.length; j++) {
        let shared = false;
        for (let a = 1; a < ls[i].pts.length && !shared; a++) {
          for (let b = 1; b < ls[j].pts.length && !shared; b++) shared = shareStretch(ls[i].pts[a - 1], ls[i].pts[a], ls[j].pts[b - 1], ls[j].pts[b]);
        }
        expect(shared, `${ls[i].id} and ${ls[j].id} share a segment`).toBe(false);
      }
    }
  });
});

describe("links take no detours", () => {
  it.each(all)("$name: every drawn link is at most 1.45x its straight distance", (c) => {
    const byId = new Map(c.entities.map((e) => [e.id, e]));
    const tracks = buildTracks(byId, c.links, c.view.show, c.view.ghost);
    // "warn" links draw a deliberately tangled mesh ("big ball of mud"); every other link is direct.
    for (const l of drawn(c).filter((x) => c.view.links[x.id] !== "warn")) {
      const t = tracks.get(l.id)!;
      const a = t.pts[0], b = t.pts[t.pts.length - 1];
      const ratio = t.length / Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]));
      expect(ratio, `${l.id} detour`).toBeLessThanOrEqual(1.45);
    }
  });
});
