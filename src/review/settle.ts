// GH-105: rubric checks that the submitted design settles by itself. Code marks these before any
// model is asked (ADR 0005); the grader only sees what is left. A settler reads the graph and the
// scenario and returns a verdict with a plain critique, or nothing when it cannot decide.
import type { DesignGraph, Level, ScenarioHidden, ScenarioPublic } from "@/src/contracts";

export type Settled = { id: string; pass: boolean; critique: string; component?: string };
type Settler = (a: { graph: DesignGraph; scenario: ScenarioPublic }) => Omit<Settled, "id">;

const readOps = (s: ScenarioPublic) => new Set(s.testCases.flatMap((t) => t.load.operations.filter((o) => o.kind === "read").map((o) => o.name)));

// A cache node that a read request reaches over a synchronous edge: not tucked away on a side path.
export function cacheOnReadPath(graph: DesignGraph, scenario: ScenarioPublic): { found: boolean; nodeId?: string } {
  const reads = readOps(scenario);
  const caches = new Set(graph.nodes.filter((n) => n.type === "cache").map((n) => n.id));
  const edge = graph.edges.find((e) => caches.has(e.to) && !e.async && (!e.ops || e.ops.some((o) => reads.has(o))));
  return edge ? { found: true, nodeId: edge.to } : { found: false };
}

// Keyed by rubric id; an item with no settler goes to the model as before.
const SETTLERS: Record<string, Record<string, Settler>> = {
  "slice.url-shortener.redirect-storm": {
    r_cache: ({ graph, scenario }) => {
      const hit = cacheOnReadPath(graph, scenario);
      return hit.found
        ? { pass: true, critique: "The design reads through a cache on the redirect path.", component: hit.nodeId }
        : { pass: false, critique: "No cache sits on the redirect path, so every redirect reads the database." };
    },
  },
};

// The scenario id can carry a level or a seed ("slice.<p>.<s>.<level>@2"); the base id keys the settlers.
const baseId = (id: string) => id.replace(/@\d+$/, "").replace(/\.(mid|senior|staff)$/, "");

export function settleChecks(scenario: ScenarioPublic, hidden: ScenarioHidden, graph: DesignGraph): Settled[] {
  const table = SETTLERS[baseId(hidden.id)];
  if (!table) return [];
  return hidden.rubric.flatMap((r) => (table[r.id] ? [{ id: r.id, ...table[r.id]({ graph, scenario }) }] : []));
}

// What a pass looks like at the learner's level, or nothing when none was written for it.
export const barFor = (item: { bars?: Partial<Record<Level, string>> }, level: Level = "mid"): string | undefined => item.bars?.[level];
