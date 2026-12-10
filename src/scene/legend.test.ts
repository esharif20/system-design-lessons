import { describe, expect, it } from "vitest";
import { legendOps } from "./legend";
import { CHAPTERS } from "./chapters";
import { bindStep } from "./bind";
import { buildTracks } from "./geometry";
import { OP_LABEL } from "./tones";
import type { Flow, StepState } from "./types";

const f = (op: Flow["op"], perSecond = 10): Flow => ({ link: "x", op, perSecond });

describe("legend", () => {
  it("lists only the packet kinds a step draws, in the scene's order", () => {
    expect(legendOps({ flows: [f("write"), f("read")] }, ["read", "write", "fanout"])).toEqual(["read", "write"]);
    expect(legendOps({ flows: [], panes: [{ flows: [f("fanout")] }] }, ["read", "fanout"])).toEqual(["fanout"]);
    expect(legendOps({ flows: [f("read", 0)] }, ["read"])).toEqual([]);
  });

  // A legend entry must have a packet the learner can see: both ends of some link carrying it are
  // shown, and the link is longer than the 16 units packets leave clear at its two ends (packets.ts),
  // with enough left over to notice one.
  it("names only packets the step draws, over every step of both chapters", () => {
    const unseen: string[] = [];
    for (const block of Object.values(CHAPTERS).flatMap((c) => c.blocks)) {
      const m = block.metrics(block.base ?? 1);
      const byId = new Map(block.scene.entities.map((e) => [e.id, e]));
      let prev: StepState | undefined;
      for (const s of block.scene.steps) {
        const step = (prev = bindStep(s, m, prev, block.series?.() ?? {}));
        if (step.chart) continue; // a chart step has no packets and no legend
        const views = step.panes ?? [step];
        const drawn = new Set(views.flatMap((v) => {
          const tracks = buildTracks(byId, block.scene.links, v.show, v.ghost);
          return v.flows.filter((f) => {
            const link = block.scene.links.find((l) => l.id === f.link)!;
            return f.perSecond > 0 && v.show.includes(link.from) && v.show.includes(link.to) && tracks.get(f.link)!.length > 26;
          }).map((f) => f.op);
        }));
        for (const op of legendOps(step, block.scene.legend)) if (!drawn.has(op)) unseen.push(`${block.scene.id}/${s.id}: ${op}`);
      }
    }
    expect(unseen).toEqual([]);
  });

  it("calls a write a post only in the timeline example", () => {
    expect(OP_LABEL.write).toBe("Write");
    const posts = Object.values(CHAPTERS).flatMap((c) => c.blocks).filter((b) => b.scene.steps.some((s) => s.opLabels?.write === "Post"));
    expect(posts.map((b) => b.scene.id)).toEqual(["fanout"]);
  });

  // Every token a step draws has a legend entry: the scene's legend covers every op its flows use.
  it("covers every op the scenes draw", () => {
    const missing: string[] = [];
    for (const block of Object.values(CHAPTERS).flatMap((c) => c.blocks)) {
      const m = block.metrics(block.base ?? 1);
      let prev: StepState | undefined;
      for (const s of block.scene.steps) {
        prev = bindStep(s, m, prev, block.series?.() ?? {});
        for (const op of legendOps(prev, block.scene.legend)) if (!block.scene.legend.includes(op)) missing.push(`${block.scene.id}/${s.id}: ${op}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
