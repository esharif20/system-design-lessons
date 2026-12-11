import { describe, expect, it } from "vitest";
import { ch02 } from "@/content/ddia-1e/ch02/chapter";
import { bindStep } from "@/src/scene/bind";

const blocks = ch02.blocks.map((b) => ({ block: b, steps: b.scene.steps.filter((s) => s.whatIf || s.predict) })).filter((x) => x.steps.length);

describe("chapter 2 what-ifs and predicts", () => {
  it("has the agreed what-ifs (Neon added ids, split, locality, wins, browser, cypher and query tasks) and five predicts", () => {
    const steps = blocks.flatMap((b) => b.steps);
    expect(steps.filter((s) => s.whatIf).map((s) => s.id)).toEqual(["languages", "ims", "shred", "locality", "ids", "connected", "split", "wins", "browser", "cypher", "tables", "triples", "datalog"]);
    expect(steps.filter((s) => s.predict).map((s) => s.id).sort()).toEqual(["ids", "locality", "recursive", "split", "wins"]);
  });

  // bindStep throws on a metric the block does not define, so binding is the check.
  it.each(blocks.map((b) => [b.block.scene.id, b] as const))("%s binds against its block's metrics", (_, { block, steps }) => {
    const metrics = block.metrics(block.slider ?? block.base ?? 1);
    for (const step of steps) {
      const bound = bindStep(step, metrics);
      for (const o of bound.whatIf?.options ?? []) {
        expect(o.note, o.id).not.toContain("{");
        for (const id of o.show) expect(block.scene.entities.map((e) => e.id), o.id).toContain(id);
        for (const id of Object.keys(o.links)) expect(block.scene.links.map((l) => l.id), o.id).toContain(id);
        for (const f of o.flows) expect(o.links, `${o.id} ${f.link}`).toHaveProperty(f.link);
      }
      if (bound.predict) {
        expect(bound.predict.options.map((o) => o.id)).toContain(bound.predict.answer);
        expect(bound.predict.why).not.toContain("{");
      }
    }
  });
});
