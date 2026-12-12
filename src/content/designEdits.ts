// Edits the full-design tests make to a reference (GH-115, GH-116): what a design looks like with one
// box gone, skipped, or folded into another. Test support only.
import type { DesignGraph, GraphEdge, TestCase } from "@/src/contracts";
import { simulate } from "@/src/sim/des";

export const failed = (g: DesignGraph, cases: TestCase[], maxRequests = 5000) => cases.flatMap((tc) => simulate(g, tc, { maxRequests }).invariants.filter((i) => !i.pass).map((i) => i.id));
const edgesOff = (g: DesignGraph, id: string) => g.edges.filter((e) => e.from !== id && e.to !== id);

// The box goes and its arrows with it: its work is not done.
export const dropped = (g: DesignGraph, id: string): DesignGraph => ({ ...g, nodes: g.nodes.filter((n) => n.id !== id), edges: edgesOff(g, id) });
// The box goes and whoever called it calls what it called, waiting for the answer.
export const joined = (g: DesignGraph, id: string): DesignGraph => {
  const bridges = g.edges.filter((e) => e.to === id).flatMap((i) =>
    g.edges.filter((o) => o.from === id).map((o): GraphEdge => ({ ...o, id: `${i.id}+${o.id}`, from: i.from, order: i.order + o.order, async: false, ops: i.ops && o.ops ? i.ops.filter((x) => o.ops!.includes(x)) : (i.ops ?? o.ops) })),
  );
  return { ...g, nodes: g.nodes.filter((n) => n.id !== id), edges: [...edgesOff(g, id), ...bridges] };
};
// One box does another's work as well as its own.
export const merged = (g: DesignGraph, id: string, into: string): DesignGraph => ({
  ...g,
  nodes: g.nodes.filter((n) => n.id !== id),
  edges: g.edges.map((e) => ({ ...e, from: e.from === id ? into : e.from, to: e.to === id ? into : e.to })).filter((e) => e.from !== e.to),
});
export const set = (g: DesignGraph, id: string, params: Record<string, number>): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, ...params } } : n)) });
