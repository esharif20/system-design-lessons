import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { DesignGraph } from "@/src/contracts/graph";
import { faults, layout } from "./layout";

type File = { id: string; referenceSolutions: { id: string; graph: DesignGraph }[] };
const refs = (readdirSync("content", { recursive: true }) as string[]).filter((f) => f.endsWith("scenario.json")).flatMap((f) => {
  const s = JSON.parse(readFileSync(`content/${f}`, "utf8")) as File;
  return s.referenceSolutions.map((r) => ({ name: `${s.id} ${r.id}`, graph: r.graph }));
});

describe("reference layout (GH-120)", () => {
  it.each(refs)("$name: no arrow crosses another or runs through a box", ({ graph }) => {
    const at = layout(graph);
    expect(faults(graph, at)).toEqual({ crossings: 0, through: 0 });
    for (const e of graph.edges) expect(at.get(e.to)!.col).toBeGreaterThan(at.get(e.from)!.col);
    const cells = [...at.values()];
    cells.forEach((a, i) => cells.slice(i + 1).forEach((b) => expect(a.col !== b.col || Math.abs(a.row - b.row) >= 1).toBe(true)));
    expect(layout(graph)).toEqual(at);
  });
  it("lays out a loop and an empty design without hanging", () => {
    expect(layout({ nodes: [], edges: [] }).size).toBe(0);
    const nodes = ["a", "b"].map((id) => ({ id, type: "app_server" }));
    expect(layout({ nodes, edges: [{ id: "1", from: "a", to: "b" }, { id: "2", from: "b", to: "a" }] }).size).toBe(2);
  });
});
