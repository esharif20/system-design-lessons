// GH-105: rubric checks that the submitted design settles by itself. Code marks these before any
// model is asked (ADR 0005); the grader only sees what is left. A settler reads the graph and the
// scenario and returns a verdict with a plain critique, or nothing when it cannot decide.
import type { DesignGraph, Level, ScenarioHidden, ScenarioPublic } from "@/src/contracts";

export type Settled = { id: string; pass: boolean; critique: string; component?: string };
type Settler = (a: { graph: DesignGraph; scenario: ScenarioPublic }) => Omit<Settled, "id">;

const readOps = (s: ScenarioPublic) => new Set(s.testCases.flatMap((t) => t.load.operations.filter((o) => o.kind === "read").map((o) => o.name)));

// Nodes a read request reaches from `from` over synchronous edges that carry a read op.
function reach(graph: DesignGraph, from: string[], reads: Set<string>): Set<string> {
  const carries = (e: DesignGraph["edges"][number]) => !e.async && (!e.ops || e.ops.some((o) => reads.has(o)));
  const seen = new Set(from);
  for (let todo = [...from]; todo.length; ) {
    const at = todo.pop()!;
    for (const e of graph.edges) if (e.from === at && carries(e) && !seen.has(e.to)) { seen.add(e.to); todo.push(e.to); }
  }
  return seen;
}

// A cache that read requests really pass through from the entry, with a database behind it: below it,
// or called on a miss by the node that called the cache. A cache off the read path does not count.
export function cacheOnReadPath(graph: DesignGraph, scenario: ScenarioPublic): { found: boolean; nodeId?: string } {
  const reads = readOps(scenario);
  const hasIn = new Set(graph.edges.map((e) => e.to));
  const entries = graph.nodes.filter((n) => !hasIn.has(n.id)).map((n) => n.id);
  const reached = reach(graph, entries, reads);
  const type = (id: string) => graph.nodes.find((n) => n.id === id)?.type;
  const dbIn = (ids: Iterable<string>) => [...ids].some((id) => type(id) === "database");
  for (const e of graph.edges) {
    if (type(e.to) !== "cache" || e.async || !reached.has(e.from) || (e.ops && !e.ops.some((o) => reads.has(o)))) continue;
    const below = dbIn(reach(graph, [e.to], reads));
    const onMiss = graph.edges.some((m) => m.missOf === e.id && dbIn(reach(graph, [m.to], reads)));
    if (below || onMiss) return { found: true, nodeId: e.to };
  }
  return { found: false };
}

// Keyed by rubric id; an item with no settler goes to the model as before.
const cacheSettlers: Record<string, Settler> = {
    r_cache: ({ graph, scenario }) => {
      const hit = cacheOnReadPath(graph, scenario);
      return hit.found
        ? { pass: true, critique: "The design reads through a cache on the read path.", component: hit.nodeId }
        : { pass: false, critique: "No cache sits on the read path, so every read goes to the database." };
    },
};
const SETTLERS: Record<string, Record<string, Settler>> = {
  "slice.url-shortener.redirect-storm": cacheSettlers,
  "slice.player-profiles.launch-night": cacheSettlers, // GH-106: the twin shares the lesson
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
