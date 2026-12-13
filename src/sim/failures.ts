// Which boxes a failure hits on a given design. Every reader of a failure goes through this, so the run,
// the "Break it" drawer and the lab agree.
import type { DesignGraph, Failure } from "@/src/contracts";

// The boxes an operation's arrows reach from a client. An arrow that names no operations carries
// whatever arrives at it, so it counts only where the operation really gets that far.
function carriers(graph: DesignGraph, op: string): Set<string> {
  const seen = new Set(graph.nodes.filter((n) => n.type === "client").map((n) => n.id));
  for (const at of seen) for (const e of graph.edges) if (e.from === at && (!e.ops || e.ops.includes(op))) seen.add(e.to);
  return seen;
}

// A box named by `nodeId` is the target by itself. Otherwise every box of `nodeType`, or with `op`
// only those the operation reaches, or with `fromQueue` those a queue hands it to; less the ones `notOp` reaches too, unless that is all of them.
export function failureTargets(graph: DesignGraph, f: Pick<Failure, "nodeId" | "nodeType" | "op" | "notOp" | "fromQueue">): string[] {
  if (graph.nodes.some((n) => n.id === f.nodeId)) return [f.nodeId];
  const { op } = f;
  const reached = op === undefined ? undefined : carriers(graph, op);
  if (f.fromQueue) {
    if (op === undefined || !reached) return [];
    const queues = new Set(graph.nodes.filter((n) => n.type === "queue" && reached.has(n.id)).map((n) => n.id));
    const takers = new Set(graph.edges.filter((e) => queues.has(e.from) && (!e.ops || e.ops.includes(op))).map((e) => e.to));
    return graph.nodes.filter((n) => takers.has(n.id)).map((n) => n.id);
  }
  if (!f.nodeType) return [];
  const hit = graph.nodes.filter((n) => n.type === f.nodeType && (!reached || reached.has(n.id))).map((n) => n.id);
  if (f.notOp === undefined) return hit;
  const shared = carriers(graph, f.notOp);
  const own = hit.filter((id) => !shared.has(id));
  return own.length ? own : hit;
}
