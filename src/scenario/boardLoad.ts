// How busy each box on the board is. A case with a burst or a schedule is quiet most of the time, so its
// stated rate would show boxes near idle that are nearly full when it counts. A box that requests wait for is
// read at the busiest moment. Work behind a queue is spread out by it, so a box there is read at the case's
// average rate.
import type { DesignGraph, TestCase } from "@/src/contracts";
import { analyse } from "@/src/sim";
import { averageOf, peakOf, peakRps } from "@/src/slices/patch";

export function boardLoad(graph: DesignGraph, cases: readonly TestCase[]): Record<string, { u: number; bottleneck: boolean }> {
  const busiest = [...cases].sort((a, b) => peakRps(b) - peakRps(a))[0];
  if (!busiest) return {};
  const steady = !busiest.load.burst && !busiest.schedule?.length;
  const all = analyse(graph, steady ? busiest : averageOf(busiest)).nodes;
  if (steady) return Object.fromEntries(all.map((n) => [n.id, { u: n.utilisation, bottleneck: n.bottleneck }]));
  const queues = new Set(graph.nodes.filter((n) => n.type === "queue").map((n) => n.id));
  const peak = new Map(analyse({ ...graph, edges: graph.edges.filter((e) => !queues.has(e.from)) }, peakOf(busiest)).nodes.map((n) => [n.id, n.utilisation]));
  const u = all.map((n) => [n.id, Math.max(n.utilisation, peak.get(n.id) ?? 0)] as const);
  const top = Math.max(0, ...u.map(([, x]) => x));
  return Object.fromEntries(u.map(([id, x]) => [id, { u: x, bottleneck: x >= 1 || (top > 0 && x === top) }]));
}
