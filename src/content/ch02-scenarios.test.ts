// @vitest-environment jsdom
import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { graphHash } from "@/src/contracts/graph";
import type { Counts, ScenarioPublic } from "@/src/contracts";
import { countCosts, countSeries } from "@/src/sim/counts";
import { modelCodeGrade } from "@/src/review/modelGrade";
import { canvasToGraph } from "@/src/whiteboard/toGraph";
import { canvasToModel } from "@/src/whiteboard/toModel";
import { modelToElements } from "@/src/whiteboard/palette";
import { loadScenario, loadTerms } from "./index";
import { loadHidden } from "./hidden";

// jsdom has no canvas; Excalidraw probes getContext("2d") at import time.
HTMLCanvasElement.prototype.getContext = (() => ({})) as never;
const { convertToExcalidrawElements } = await import("@excalidraw/excalidraw");

const BOOK = "ddia-1e";
const slugs = readdirSync(path.join(process.cwd(), "content", BOOK, "ch02", "scenarios")).sort();
const ids = slugs.map((s) => `${BOOK}.2.${s}`);
const termNames = new Set(loadTerms(BOOK, 2).map((t) => t.term));
const scenario = (slug: string) => loadScenario(`${BOOK}.2.${slug}`);

// Headings the indexed book has for the passages these scenarios lean on (see ch02.test.ts).
const SECTIONS = new Set([
  "The Object-Relational Mismatch",
  "Many-to-One and Many-to-Many Relationships",
  "Relational Versus Document Databases Today",
  "The Cypher Query Language",
  "Graph Queries in SQL",
]);

// A reference's numbers live in prose ("In this scenario's model, “Show a profile” takes 1 round
// trip ..."), so they could drift from the model they describe. Every number stated there is read
// back and compared with countCosts. A run of labels shares the figures that follow it.
const METRICS: [RegExp, keyof Counts][] = [
  [/^([\d,]+) round trips?/, "roundTrips"],
  [/^([\d,]+) records? looked up/, "lookups"],
  [/^([\d,]+) records? rewritten/, "copiesUpdated"],
  [/^joins (\d+) deep/, "joinDepth"],
  [/^([\d,]+) graph hops?/, "hops"],
];
type Claim = { label: string; metric: keyof Counts; value: number };
export function statedCounts(whyMd: string): Claim[] {
  const claims: Claim[] = [];
  for (const sentence of whyMd.split(/(?<=\.) /).filter((s) => s.startsWith("In this scenario's model"))) {
    let group: string[] = [];
    let open = false; // true once figures have followed the current labels
    for (let i = 0; i < sentence.length; i++) {
      const rest = sentence.slice(i);
      const label = /^“([^”]+)”/.exec(rest);
      if (label) {
        if (open) group = [];
        open = false;
        group.push(label[1]);
        i += label[0].length - 1;
        continue;
      }
      if (i > 0 && /\w/.test(sentence[i - 1])) continue; // only match figures at a word start
      for (const [re, metric] of METRICS) {
        const m = re.exec(rest);
        if (!m) continue;
        for (const l of group) claims.push({ label: l, metric, value: Number(m[1].replaceAll(",", "")) });
        open = true;
        i += m[0].length - 1;
        break;
      }
    }
  }
  return claims;
}

describe("chapter 2 scenarios", () => {
  it("are the three planned data-model scenarios", () => {
    expect(slugs).toEqual(["graph-or-not", "profile-store", "schema-evolution"]);
  });

  it("reads stated counts, sharing figures across a run of labels", () => {
    expect(statedCounts("Intro. In this scenario's model, “A”, “B” and “C” each mean 1 record rewritten, while “D” takes 2 round trips and 61 records looked up.")).toEqual([
      { label: "A", metric: "copiesUpdated", value: 1 },
      { label: "B", metric: "copiesUpdated", value: 1 },
      { label: "C", metric: "copiesUpdated", value: 1 },
      { label: "D", metric: "roundTrips", value: 2 },
      { label: "D", metric: "lookups", value: 61 },
    ]);
    expect(statedCounts("In this scenario's model, “A” is 1 round trip but 2,500,001 records looked up and joins 2 deep, over the budget of 15.")).toEqual([
      { label: "A", metric: "roundTrips", value: 1 },
      { label: "A", metric: "lookups", value: 2500001 },
      { label: "A", metric: "joinDepth", value: 2 },
    ]);
  });
});

describe.each(ids)("scenario %s", (id) => {
  const s = loadScenario(id);
  const h = loadHidden(id);
  const refs = s.referenceSolutions;

  it("is graded on a data model, with matching hidden data", () => {
    expect(s.grading).toBe("model");
    expect(s.testCases).toEqual([]);
    expect(h.id).toBe(id);
    expect(h.estimateBands.map((b) => b.id).sort()).toEqual(s.estimates.map((x) => x.id).sort());
    for (const b of h.estimateBands) expect(b.low).toBeLessThan(b.high);
    expect(h.facts.some((f) => f.matters)).toBe(true);
    expect(h.facts.some((f) => !f.matters)).toBe(true);
    expect(h.rubric.length).toBeGreaterThanOrEqual(4);
    // Some requirements are counted by code and at least one is judged by the AI grader.
    expect(h.requirements.some((r) => r.code)).toBe(true);
    expect(h.requirements.some((r) => !r.code)).toBe(true);
  });

  it("says its numbers are ours, and cites chapter 2 by a known section", () => {
    expect(`${s.briefMd}\n${s.contextMd}`).toContain("example values of ours, not the book's"); // GH-87: the context card carries it
    for (const r of refs) for (const ref of r.refs) expect(SECTIONS).toContain(ref.section);
    for (const r of refs) for (const ref of r.refs) expect(ref).toMatchObject({ book: BOOK, chapter: 2 });
    for (const c of s.concepts) expect(termNames).toContain(c.term);
  });

  it("has three references ranked worst to best, drawn from the palette", () => {
    expect(refs.map((r) => r.rank)).toEqual([1, 2, 3]);
    for (const r of refs) for (const n of r.graph.nodes) expect(s.palette).toContain(n.type);
  });

  it("states counts in each reference's explanation that its model really has", () => {
    for (const r of refs) {
      const counts = countCosts(r.model!, s.workload!);
      const claims = statedCounts(r.whyMd);
      expect(claims.length, r.id).toBeGreaterThan(0);
      for (const c of claims) {
        const op = counts.find((x) => x.label === c.label);
        expect(op, `${r.id}: “${c.label}” is not a workload operation`).toBeDefined();
        expect(op![c.metric], `${r.id}: “${c.label}” ${c.metric}`).toBe(c.value);
      }
    }
  });

  it("marks the best reference passing every counted requirement, and the worst failing one", () => {
    const grade = (rank: number) => modelCodeGrade(s, h, refs.find((r) => r.rank === rank)!.model).requirements;
    expect(grade(3).filter((r) => !r.pass)).toEqual([]);
    expect(grade(1).some((r) => !r.pass)).toBe(true);
    for (const r of refs) expect(modelCodeGrade(s, h, r.model).gaps, r.id).toEqual([]);
  });

  it("draws charts that tell the references apart as the axis grows", () => {
    expect(s.charts.length).toBeGreaterThan(0);
    for (const ch of s.charts) {
      const op = s.workload!.find((o) => o.id === ch.op)!;
      const series = refs.map((r) => countSeries(r.model!, op, ch.axis, ch.xs).map((p) => p.counts?.[ch.metric]));
      expect(series.some((ys) => new Set(ys).size > 1), `${ch.op} ${ch.metric} is flat for every reference`).toBe(true);
    }
  });

  it("round trips every reference through the whiteboard, cards and all", () => {
    for (const r of refs) {
      const els = convertToExcalidrawElements(modelToElements(r.graph, r.model!) as never) as never[];
      const g = canvasToGraph(els);
      expect(g.warnings).toEqual([]);
      expect(graphHash(g.graph)).toBe(graphHash(r.graph));
      expect(canvasToModel(els, s.domain!)).toEqual({ model: r.model, warnings: [] });
    }
  });
});

// The bands are checked against the counts where the counts can say: the estimate questions ask for
// exactly what the worst reference pays, so a change to the domain sizes has to move the bands too.
describe("chapter 2 estimate bands", () => {
  const band = (slug: string, id: string) => loadHidden(`${BOOK}.2.${slug}`).estimateBands.find((b) => b.id === id)!;
  const inBand = (slug: string, id: string, v: number) => {
    const b = band(slug, id);
    expect(v, `${slug} ${id}`).toBeGreaterThanOrEqual(b.low);
    expect(v, `${slug} ${id}`).toBeLessThanOrEqual(b.high);
  };
  const op = (s: ScenarioPublic, refId: string, opId: string) => countCosts(s.referenceSolutions.find((r) => r.id === refId)!.model!, s.workload!).find((c) => c.op === opId)!;
  const count = (s: ScenarioPublic, entity: string) => s.domain!.entities.find((e) => e.id === entity)!.count;

  it("profile-store", () => {
    const s = scenario("profile-store");
    // 8 million visitors × 15 views over a day, three times that at the peak.
    inBand("profile-store", "peak_views", ((8_000_000 * 15) / 86_400) * 3);
    // The rename touches the region record plus every copy: the question asks for the copies.
    inBand("profile-store", "region_copies", op(s, "copied-documents", "rename-region").copiesUpdated - 1);
  });

  it("schema-evolution", () => {
    const s = scenario("schema-evolution");
    inBand("schema-evolution", "backfill_rows", count(s, "member"));
    inBand("schema-evolution", "partner_copies", op(s, "documents-on-read", "rename-partner").copiesUpdated - 1);
  });

  it("graph-or-not", () => {
    const s = scenario("graph-or-not");
    const pymk = s.workload!.find((o) => o.id === "people-you-may-know")!;
    const [two, three] = countSeries(s.referenceSolutions[2].model!, pymk, { kind: "depth" }, [2, 3]);
    inBand("graph-or-not", "pymk_two", two.counts!.lookups);
    inBand("graph-or-not", "pymk_three", three.counts!.lookups);
  });
});
