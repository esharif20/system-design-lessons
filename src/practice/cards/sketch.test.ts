import { describe, expect, it } from "vitest";
import { loadProblems } from "@/src/problems/load";
import { ICON_PATHS } from "./Diagram";
import { sketchOf } from "./sketch";

describe("sketchOf", () => {
  const problems = loadProblems();

  it("draws something for every problem, with no two nodes on one spot", () => {
    for (const p of problems) {
      const s = sketchOf(p);
      expect(s.nodes.length, p.id).toBeGreaterThan(1);
      expect(new Set(s.nodes.map((n) => `${n.col},${n.row}`)).size, p.id).toBe(s.nodes.length);
      for (const n of s.nodes) expect(ICON_PATHS[n.icon], p.id).toBeTruthy();
      for (const [a, b] of s.edges) expect(s.nodes[a] && s.nodes[b], p.id).toBeTruthy();
    }
  });

  it("draws the weakest approach's components, not a better one's", () => {
    const p = problems.find((x) => x.id === "celebrity-timeline")!;
    const weakest = [...p.approaches].sort((a, b) => a.rank - b.rank)[0];
    expect(sketchOf(p).nodes.map((n) => n.icon)).toEqual(weakest.graph!.nodes.map((n) => n.type));
  });
});
