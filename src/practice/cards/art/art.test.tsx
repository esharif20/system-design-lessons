import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { listSlices } from "@/src/content/slices";
import { loadProblems } from "@/src/problems/load";
import { Art } from "./Art";
import { DRAWINGS } from "./drawings";

const ids = [...loadProblems().map((p) => p.id), ...listSlices().map((s) => s.id)];
const draw = (id: string) => renderToStaticMarkup(<Art id={id} />);

describe("card drawings", () => {
  it("has one for every problem and slice, and none left over", () => {
    expect(Object.keys(DRAWINGS).sort()).toEqual([...ids].sort());
  });

  it("never draws two alike", () => {
    expect(new Set(ids.map(draw)).size).toBe(ids.length);
  });

  it("keeps the family rules: one accent group, one stroke width, no text", () => {
    for (const id of ids) {
      const svg = draw(id);
      expect(svg.match(/class="stroke-accent"/g), id).toHaveLength(1);
      expect(svg.match(/stroke-width=/g), id).toHaveLength(1);
      expect(svg, id).not.toContain("<text");
    }
  });
});
