import { describe, expect, it } from "vitest";
import { legendOps } from "./legend";
import { CHAPTERS } from "./chapters";
import { bindStep } from "./bind";
import type { Flow, StepState } from "./types";

const f = (op: Flow["op"], perSecond = 10): Flow => ({ link: "x", op, perSecond });

describe("legend", () => {
  it("lists only the packet kinds a step draws, in the scene's order", () => {
    expect(legendOps({ flows: [f("write"), f("read")] }, ["read", "write", "fanout"])).toEqual(["read", "write"]);
    expect(legendOps({ flows: [], panes: [{ flows: [f("fanout")] }] }, ["read", "fanout"])).toEqual(["fanout"]);
    expect(legendOps({ flows: [f("read", 0)] }, ["read"])).toEqual([]);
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
