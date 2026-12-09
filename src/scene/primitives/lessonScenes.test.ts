// Structural checks for the lesson scenes written as data (reliability, datasystems, maintainability):
// every id a step names exists, every metric resolves, copy stays short, and each lesson step has a scene step.
import { describe, expect, it } from "vitest";
import { reliability, reliabilityMetrics } from "@/content/ddia-1e/ch01/scenes/reliability";
import { datasystems, datasystemsMetrics } from "@/content/ddia-1e/ch01/scenes/datasystems";
import { maintainability, maintainabilityMetrics } from "@/content/ddia-1e/ch01/scenes/maintainability";
import { bindStep } from "../bind";
import type { Metrics, SceneSpec } from "../types";

const cases: { spec: SceneSpec; metrics: Metrics; steps: string[] }[] = [
  {
    spec: reliability,
    metrics: reliabilityMetrics,
    // lesson.md steps 2.1 to 2.7; 2.2 has two states (fault, failure), 2.4 two (disks, machine), 2.6 two (push, rollback).
    steps: ["working", "fault", "failure", "chaos", "disks", "machine", "bug", "cascade", "push", "rollback", "photos"],
  },
  { spec: datasystems, metrics: datasystemsMetrics, steps: ["api", "stitched", "lenses", "page"] }, // lesson steps 1.1, 1.1, 1.2, 5.1
  { spec: maintainability, metrics: maintainabilityMetrics, steps: ["after", "operability", "simplicity", "evolve"] }, // 4.1 to 4.4
];

describe.each(cases)("scene $spec.id", ({ spec, metrics, steps }) => {
  const ids = new Set(spec.entities.map((e) => e.id));
  const links = new Set(spec.links.map((l) => l.id));
  it("covers every lesson step in order", () => {
    expect(spec.steps.map((s) => s.id)).toEqual(steps);
  });
  it("links join entities that exist", () => {
    for (const l of spec.links) {
      expect(ids.has(l.from), l.id).toBe(true);
      expect(ids.has(l.to), l.id).toBe(true);
    }
  });
  it.each(spec.steps.map((s) => [s.id, s] as const))("step %s names real entities and links, and binds", (_id, s) => {
    const shown = new Set(s.show);
    for (const id of [...s.show, ...(s.ghost ?? []), ...s.camera.focus, ...(s.camera.phoneFocus ?? []), ...Object.keys(s.util), ...(s.flags ?? []).map((f) => f.at), ...Object.keys(s.tags ?? {}), ...Object.keys(s.stacks ?? {})]) {
      expect(ids.has(id), `${s.id}: entity ${id}`).toBe(true);
    }
    for (const id of [...s.camera.focus, ...Object.keys(s.util), ...(s.flags ?? []).map((f) => f.at), ...Object.keys(s.tags ?? {})]) expect(shown.has(id), `${s.id}: ${id} is shown`).toBe(true);
    for (const l of [...Object.keys(s.links), ...s.flows.map((f) => f.link)]) {
      expect(links.has(l), `${s.id}: link ${l}`).toBe(true);
    }
    for (const f of s.flows) {
      const link = spec.links.find((x) => x.id === f.link)!;
      expect(shown.has(link.from) && shown.has(link.to), `${s.id}: flow ${f.link} between shown entities`).toBe(true);
    }
    for (const p of s.panes ?? []) {
      for (const id of [...p.show, ...Object.keys(p.util), ...(p.flags ?? []).map((f) => f.at), ...Object.keys(p.tags ?? {})]) expect(ids.has(id), `${s.id}/${p.label}: ${id}`).toBe(true);
      for (const l of [...Object.keys(p.links), ...p.flows.map((f) => f.link)]) expect(links.has(l), `${s.id}/${p.label}: link ${l}`).toBe(true);
    }
    const bound = bindStep(s, metrics); // throws on a metric that is not defined
    for (const line of bound.body) expect(line.split(/\s+/).length, `${s.id}: "${line}"`).toBeLessThanOrEqual(25);
    expect(bound.body.length).toBeGreaterThanOrEqual(2);
    expect(bound.body.length).toBeLessThanOrEqual(4);
    expect(bound.body.join(" ")).not.toMatch(/undefined|NaN|Infinity/);
  });
});

describe("reliability numbers", () => {
  it("the disk sum lands on the book's about one a day", () => {
    expect(Math.round(reliabilityMetrics["disks.perDay"])).toBe(1);
  });
  it("losing one of three servers lifts the others from 50% to 75%", () => {
    expect(reliabilityMetrics["util.all"]).toBeCloseTo(0.5);
    expect(reliabilityMetrics["util.one"]).toBeCloseTo(0.75);
  });
});

describe("maintainability numbers", () => {
  it("a full mesh of five boxes has ten links; behind one API there are four", () => {
    expect(maintainabilityMetrics["mesh.links"]).toBe(10);
    expect(maintainabilityMetrics["star.links"]).toBe(4);
  });
});
