// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { graphHash } from "@/src/contracts/graph";
import { canvasToGraph } from "@/src/whiteboard/toGraph";
import { graphToElements } from "@/src/whiteboard/palette";
import { loadBook, loadScenario, loadTerms } from "./index";
import { loadHidden } from "./hidden";

// jsdom has no canvas; Excalidraw probes getContext("2d") at import time.
HTMLCanvasElement.prototype.getContext = (() => ({})) as never;
const { convertToExcalidrawElements } = await import("@excalidraw/excalidraw");

const BOOK = "ddia-1e";
const CH = path.join(process.cwd(), "content", BOOK, "ch01");
const scenarioIds = readdirSync(path.join(CH, "scenarios")).map((s) => `${BOOK}.1.${s}`);

describe("chapter 1 content", () => {
  it("has the book with one live chapter", () => {
    const book = loadBook(BOOK);
    expect(book.chapters).toHaveLength(12);
    expect(book.chapters.filter((c) => c.status === "live").map((c) => c.n)).toEqual([1]);
  });

  it("has terms that cite chapter 1 pages", () => {
    const terms = loadTerms(BOOK, 1);
    expect(terms.length).toBeGreaterThan(15);
    for (const t of terms) expect(t.ref).toMatchObject({ book: BOOK, chapter: 1 });
    expect(terms.map((t) => t.term)).toEqual(expect.arrayContaining(["load parameters", "fan-out", "tail latencies"]));
  });

  it("has both scenarios", () => {
    expect(scenarioIds.sort()).toEqual([`${BOOK}.1.home-timeline`, `${BOOK}.1.llm-latency-budget`]);
  });
});

describe.each(scenarioIds)("scenario %s", (id) => {
  const s = loadScenario(id);
  const h = loadHidden(id);

  it("has matching hidden data", () => {
    expect(h.id).toBe(id);
    expect(h.estimateBands.map((b) => b.id).sort()).toEqual(s.estimates.map((x) => x.id).sort());
    for (const b of h.estimateBands) expect(b.low).toBeLessThan(b.high);
    expect(h.facts.some((f) => f.matters)).toBe(true);
    expect(h.facts.some((f) => !f.matters)).toBe(true);
    expect(h.rubric.length).toBeGreaterThanOrEqual(6);
  });

  it("has three references ranked worst to best, drawn from the palette", () => {
    expect(s.referenceSolutions.map((r) => r.rank)).toEqual([1, 2, 3]);
    for (const r of s.referenceSolutions) {
      for (const n of r.graph.nodes) expect(s.palette).toContain(n.type);
    }
  });

  it("only uses operations and nodes that exist", () => {
    const opNames = new Set(s.testCases.flatMap((t) => t.load.operations.map((o) => o.name)));
    for (const r of s.referenceSolutions) {
      const ids = new Set(r.graph.nodes.map((n) => n.id));
      for (const e of r.graph.edges) {
        expect(ids.has(e.from) && ids.has(e.to)).toBe(true);
        for (const op of e.ops ?? []) expect(opNames).toContain(op);
      }
      for (const t of s.testCases) {
        for (const f of t.failures) expect(ids).toContain(f.nodeId);
        for (const i of t.invariants) if (i.kind === "p99_below" && i.op) expect(opNames).toContain(i.op);
      }
    }
  });

  it("round trips every reference through the whiteboard by graphHash", () => {
    for (const r of s.referenceSolutions) {
      const els = convertToExcalidrawElements(graphToElements(r.graph) as never) as never[];
      const { graph, warnings } = canvasToGraph(els);
      expect(warnings).toEqual([]);
      expect(graphHash(graph)).toBe(graphHash(r.graph));
    }
  });
});

describe("citations", () => {
  it("gives every ch01 ref a section", () => {
    const refs: unknown[] = [...loadTerms(BOOK, 1).map((t) => t.ref)];
    for (const id of scenarioIds) {
      const s = loadScenario(id);
      refs.push(...s.concepts.map((c) => c.ref), ...s.referenceSolutions.flatMap((r) => r.refs));
    }
    expect(refs.length).toBeGreaterThan(30);
    for (const r of refs) expect((r as { section?: string }).section?.length).toBeGreaterThan(0);
  });
});

describe("explainer and diagrams", () => {
  const mdx = readFileSync(path.join(CH, "explainer.mdx"), "utf8");
  const diagrams = JSON.parse(readFileSync(path.join(CH, "diagrams.json"), "utf8"));

  it("has the three diagram placeholders, each with data", () => {
    for (const id of ["load-parameters", "percentiles", "fanout"]) {
      expect(mdx).toContain(`<Diagram id="${id}" />`);
      expect(diagrams[id]).toBeDefined();
    }
  });

  it("has diagram numbers that agree with themselves", () => {
    const p = diagrams.percentiles;
    expect(p.responseTimesMs).toHaveLength(100);
    expect(p.p99).toBeGreaterThan(p.p95);
    expect(p.p95).toBeGreaterThan(p.p50);
    expect(p.mean).toBeGreaterThan(p.p50);
    const f = diagrams.fanout;
    expect(f.chanceAtLeastOneSlow[f.calls.indexOf(10)]).toBeCloseTo(1 - 0.99 ** 10, 3);
  });
});
