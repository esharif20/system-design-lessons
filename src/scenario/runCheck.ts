import type { DesignGraph } from "@/src/contracts";

type Verdict = { ok: true } | { ok: false; message: string };

// Refuses a run that could only produce a misleading result. The messages name the fix, in the
// board's own labels, because a learner has never seen the node ids.
export function checkRunnable(graph: DesignGraph, labelOf: (nodeId: string) => string): Verdict {
  if (graph.nodes.length === 0) return { ok: false, message: "Draw something first. Add a Client and the components it calls, then run." };
  const isClient = new Map(graph.nodes.map((n) => [n.id, n.type === "client"]));
  const clients = graph.nodes.filter((n) => n.type === "client");
  const notConnected = "Your client is not connected to anything yet. Draw an arrow from the Client to the first component it calls, such as the Load balancer or App server.";
  if (clients.length === 0) return { ok: true }; // nothing to anchor the check on; the simulator reports what it needs
  for (const c of clients) {
    if (!graph.edges.some((e) => e.from === c.id)) return { ok: false, message: clients.length > 1 ? `${labelOf(c.id)} is not connected to anything yet. Draw an arrow from it to the first component it calls.` : notConnected };
  }
  const seen = new Set(clients.map((c) => c.id));
  const queue = [...seen];
  while (queue.length) {
    const id = queue.pop()!;
    for (const e of graph.edges) {
      if (e.from !== id) continue;
      if (isClient.get(e.to) === false) return { ok: true };
      if (!seen.has(e.to)) { seen.add(e.to); queue.push(e.to); }
    }
  }
  return { ok: false, message: notConnected };
}

// Simulator warnings quote node and edge ids; swap them for what the learner sees on the board.
export function friendlyWarnings(warnings: string[], graph: DesignGraph, labelOf: (nodeId: string) => string): string[] {
  const subs: [string, string][] = [
    ...graph.nodes.map((n): [string, string] => [n.id, labelOf(n.id)]),
    ...graph.edges.map((e): [string, string] => [e.id, `the arrow from ${labelOf(e.from)} to ${labelOf(e.to)}`]),
  ].sort((a, b) => b[0].length - a[0].length);
  // One pass over a combined pattern so a label that contains another id is never rewritten twice.
  if (subs.length === 0) return warnings;
  const map = new Map(subs);
  const re = new RegExp(subs.map(([id]) => id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
  return warnings.map((w) => w.replace(re, (m) => map.get(m) ?? m));
}
