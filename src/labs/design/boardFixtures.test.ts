// The board-reading report: every reference design in content/, drawn, broken one way at a time, and
// read back by today's converter. Run it with --silent=false to see the table.
import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { graphHash } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { loadProblems } from "@/src/problems/load";
import { canvasToGraph } from "@/src/whiteboard/toGraph";
import { accept, suggest } from "@/src/whiteboard/read/suggest";
import { fixtureSet, mutate, report, reportTable, score, type Source } from "./boardFixtures";

function sources(): Source[] {
  const out: Source[] = [];
  const book = path.join(process.cwd(), "content", "ddia-1e");
  for (const ch of readdirSync(book).filter((d) => /^ch\d+$/.test(d))) {
    let slugs: string[] = [];
    try { slugs = readdirSync(path.join(book, ch, "scenarios")); } catch { continue; }
    for (const slug of slugs) {
      const s = loadScenario(`ddia-1e.${Number(ch.slice(2))}.${slug}`);
      const ops = s.testCases[0]?.load.operations ?? [];
      for (const r of s.referenceSolutions) if (r.graph?.nodes.length) out.push({ id: `${slug}/${r.id}`, graph: r.graph, ops });
    }
  }
  for (const p of loadProblems()) {
    const ops = p.testCases[0]?.load.operations ?? [];
    for (const a of p.approaches) if (a.graph?.nodes.length) out.push({ id: `${p.id}/${a.id}`, graph: a.graph, ops });
  }
  return out;
}

// The reader (GH-94): every suggestion accepted, then the ordinary converter.
const readAll = (els: Parameters<typeof canvasToGraph>[0], f: { ops: Source["ops"] }) => canvasToGraph(accept(els, suggest(els, { ops: f.ops })));

describe("board fixtures", () => {
  const src = sources();
  const set = fixtureSet(src);
  const rows = report(set, canvasToGraph);
  const row = (m: string) => rows.find((r) => r.mutation === m)!;
  const read = report(set, readAll);
  const readRow = (m: string) => read.find((r) => r.mutation === m)!;

  it("draws enough reference designs, the same way every time, and never touches them", () => {
    expect(src.length).toBeGreaterThanOrEqual(20);
    const hashes = src.map((s) => graphHash(s.graph));
    expect(fixtureSet(src).map((f) => f.target)).toEqual(set.map((f) => f.target));
    expect(src.map((s) => graphHash(s.graph))).toEqual(hashes);
    // Every failure mode is in the set.
    expect(new Set(set.map((f) => f.mutation))).toEqual(new Set(["none", "stripSdm", "arrowOff", "arrowLabel", "count", "reversed", "returnArrow"]));
    console.log(`\nBoard reading, canvasToGraph, ${src.length} reference designs:\n${reportTable(rows)}\n`);
    console.log(`\nWith the reader's suggestions accepted (GH-94):\n${reportTable(read)}\n`);
  });

  it("reads an untouched board back exactly", () => {
    const r = row("none");
    for (const k of ["nodes", "edges", "nodeAttrs", "edgeAttrs"] as const) expect(r[k]).toEqual({ precision: 1, recall: 1 });
  });

  it("scores what today's converter loses, mode by mode (the baseline to beat)", () => {
    expect(row("stripSdm").nodes.recall).toBeLessThan(1); // the plain box is dropped, and its arrows with it
    expect(row("stripSdm").nodes.precision).toBe(1);
    expect(row("stripSdm").edges.recall).toBeLessThan(1);
    expect(row("arrowOff").edges.recall).toBeLessThan(1);
    expect(row("arrowOff").nodes.recall).toBe(1);
    expect(row("arrowLabel").edges.recall).toBe(1); // the arrow is kept, its label is not read
    expect(row("arrowLabel").edgeAttrs.recall).toBeLessThan(1);
    expect(row("count").nodes.recall).toBe(1);
    expect(row("count").nodeAttrs.recall).toBeLessThan(1);
  });

  it("scores by node and edge identity, with counts and operations as attributes", () => {
    const g = src[0].graph;
    expect(score(g, g).nodes).toEqual({ tp: g.nodes.length, fp: 0, fn: 0 });
    const f = mutate(src[0], "stripSdm")!;
    const s = score(f.intended, canvasToGraph(f.elements).graph);
    expect(s.nodes.fn).toBe(1);
    expect(s.nodes.fp).toBe(0);
  });

  it("the reader never makes an untouched board worse, and recovers plain labelled boxes", () => {
    for (const k of ["nodes", "edges", "nodeAttrs", "edgeAttrs"] as const) expect(readRow("none")[k]).toEqual({ precision: 1, recall: 1 });
    expect(readRow("stripSdm").nodes.recall).toBeGreaterThan(row("stripSdm").nodes.recall);
    expect(readRow("stripSdm").nodes.precision).toBeGreaterThanOrEqual(0.95);
    expect(readRow("arrowOff").edges.recall).toBeGreaterThan(row("arrowOff").edges.recall);
    expect(readRow("arrowOff").edges.precision).toBe(1);
    expect(readRow("arrowLabel").edgeAttrs.recall).toBeGreaterThan(row("arrowLabel").edgeAttrs.recall);
    expect(readRow("count").nodeAttrs.recall).toBeGreaterThan(row("count").nodeAttrs.recall);
    expect(readRow("reversed").edges.recall).toBeGreaterThan(row("reversed").edges.recall);
    expect(readRow("returnArrow").edges.precision).toBeGreaterThan(row("returnArrow").edges.precision);
  });
});
