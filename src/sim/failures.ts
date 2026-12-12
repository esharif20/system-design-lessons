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
// only those the operation reaches.
export function failureTargets(graph: DesignGraph, f: Pick<Failure, "nodeId" | "nodeType" | "op">): string[] {
  if (graph.nodes.some((n) => n.id === f.nodeId)) return [f.nodeId];
  if (!f.nodeType) return [];
  const reached = f.op === undefined ? undefined : carriers(graph, f.op);
  return graph.nodes.filter((n) => n.type === f.nodeType && (!reached || reached.has(n.id))).map((n) => n.id);
}
