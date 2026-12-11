// The generated boards of src/labs/design/boardFixtures.ts (reference designs drawn by rule, one slip
// each) as acceptance drawings. A smoke test of the pipeline only: they assume a tidy drawing, so the
// reader is never fixed against them, and the report keeps them apart from the real corpus.
import { readdirSync } from "node:fs";
import path from "node:path";
import { loadScenario } from "@/src/content";
import { fixtureSet, type Source } from "@/src/labs/design/boardFixtures";
import { loadProblems } from "@/src/problems/load";
import type { El } from "../read/suggest";
import type { Drawing } from "./intent";

type Scenarioed = Source & { scenario: string };

export function generatedSources(): Scenarioed[] {
  const out: Scenarioed[] = [];
  const book = path.join(process.cwd(), "content", "ddia-1e");
  for (const ch of readdirSync(book).filter((d) => /^ch\d+$/.test(d))) {
    let slugs: string[] = [];
    try {
      slugs = readdirSync(path.join(book, ch, "scenarios"));
    } catch {
      continue;
    }
    for (const slug of slugs) {
      const scenario = `ddia-1e.${Number(ch.slice(2))}.${slug}`;
      const s = loadScenario(scenario);
      const ops = s.testCases[0]?.load.operations ?? [];
      for (const r of s.referenceSolutions) if (r.graph?.nodes.length) out.push({ id: `${slug}/${r.id}`, graph: r.graph, ops, scenario });
    }
  }
  for (const p of loadProblems()) {
    const ops = p.testCases[0]?.load.operations ?? [];
    for (const a of p.approaches) if (a.graph?.nodes.length) out.push({ id: `${p.id}/${a.id}`, graph: a.graph, ops, scenario: p.id });
  }
  return out;
}

export function generatedDrawings(sources = generatedSources()): Drawing[] {
  const scenarioOf = new Map(sources.map((s) => [s.id, s.scenario]));
  return fixtureSet(sources).map((f) => {
    const elOf = new Map(Object.entries(f.nodeOf).map(([el, node]) => [node, el]));
    const el = (node: string) => elOf.get(node) ?? node;
    return {
      id: f.id,
      generated: true,
      elements: f.elements as El[],
      intent: {
        scenario: scenarioOf.get(f.source)!,
        style: "kit",
        heldOut: false,
        nodes: f.intended.nodes.map((n) => ({ elementId: el(n.id), type: n.type, profile: n.profile, label: n.label, params: n.params })),
        edges: f.intended.edges.map((e) => ({ from: el(e.from), to: el(e.to), ops: e.ops, async: e.async, order: e.missOf ? undefined : e.order, fanout: e.fanout })),
        ignore: [],
        why: `generated: ${f.mutation}`,
      },
    };
  });
}
