// "Break it" on the learner's own design (GH-90 part 4): their nodes and edges, laid out by depth from
// the clients, and a frame at time t (0 before, 1 after) built from the two sim results only. No new
// engine: utilisation and throughput are interpolated between the plain run and the probe run.
import type { DesignGraph, SimResult } from "@/src/contracts";
import type { Entity, Flag, Link, LinkStyle, SceneComponentKind, Tone, View } from "@/src/scene/types";

const TONE: Record<string, Tone> = { client: "neutral", load_balancer: "neutral", app_server: "compute", cache: "memory", database: "storage", queue: "async", llm_call: "model" };
// The scene kit draws seven kinds; the rest borrow the nearest shape, and keep their own label.
const KIND: Record<string, SceneComponentKind> = { cdn: "cache", object_store: "database", search_index: "database", api_gateway: "load_balancer", rate_limiter: "load_balancer", worker: "app_server" };
const kindOf = (t: string): SceneComponentKind => KIND[t] ?? (t as SceneComponentKind);
// The fault lands early in the replay, so most of it shows the system living with it.
export const FAULT_AT = 0.15;

// Columns by the longest path from a node with no callers; rows in board order within a column.
export function layout(graph: DesignGraph, labelOf: (id: string) => string): { entities: Entity[]; links: Link[] } {
  const into = new Map<string, string[]>();
  for (const e of graph.edges) into.set(e.to, [...(into.get(e.to) ?? []), e.from]);
  const depth = new Map<string, number>();
  const visit = (id: string, seen: Set<string>): number => {
    if (depth.has(id)) return depth.get(id)!;
    if (seen.has(id)) return 0; // a cycle: break it where it closes
    seen.add(id);
    const d = Math.max(-1, ...(into.get(id) ?? []).map((f) => visit(f, seen))) + 1;
    depth.set(id, d);
    return d;
  };
  for (const n of graph.nodes) visit(n.id, new Set());
  const rows = new Map<number, number>();
  const entities = graph.nodes.map((n): Entity => {
    const d = depth.get(n.id) ?? 0;
    const r = rows.get(d) ?? 0;
    rows.set(d, r + 1);
    return { id: n.id, kind: kindOf(n.type), at: [d * 6, r * 4], label: labelOf(n.id), tone: TONE[n.type] ?? "neutral" };
  });
  const links = graph.edges.map((e): Link => ({ id: e.id, from: e.from, to: e.to, ops: ["read"] }));
  return { entities, links };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const pctOf = (u: number) => `${Math.round(u * 100)}%`;

export function frame(graph: DesignGraph, before: SimResult, after: SimResult, down: string[], t: number): View {
  const at = (r: SimResult, id: string) => r.nodes.find((n) => n.id === id);
  const faulted = t >= FAULT_AT;
  // After the fault, the replay eases from the before numbers to the after ones.
  const k = faulted ? Math.min(1, (t - FAULT_AT) / (1 - FAULT_AT)) : 0;
  const util: Record<string, number> = {};
  const tags: Record<string, string> = {};
  const held: Record<string, number> = {};
  const flags: Flag[] = [];
  for (const n of graph.nodes) {
    if (n.type === "client") continue;
    const u = lerp(at(before, n.id)?.utilisation ?? 0, down.includes(n.id) ? 0 : (at(after, n.id)?.utilisation ?? 0), k);
    if (faulted && down.includes(n.id)) {
      flags.push({ at: n.id, text: "down", level: "bad" });
      continue;
    }
    util[n.id] = u;
    if (u >= 1) {
      flags.push({ at: n.id, text: `saturated, ${pctOf(u)}`, level: "bad" });
      // A saturated node's queue grows for as long as it stays over capacity.
      held[n.id] = Math.min(8, Math.ceil((u - 1) * 10 * k) + 1);
    }
  }
  const links: Record<string, LinkStyle> = {};
  const flows: View["flows"] = [];
  for (const e of graph.edges) {
    const cut = faulted && (down.includes(e.from) || down.includes(e.to));
    links[e.id] = cut ? "cut" : "active";
    if (cut) continue;
    const rps = lerp(at(before, e.to)?.throughputRps ?? 0, at(after, e.to)?.throughputRps ?? 0, k);
    if (rps > 0) flows.push({ link: e.id, op: (util[e.to] ?? 0) >= 1 ? "fail" : "read", perSecond: rps });
  }
  return { show: graph.nodes.map((n) => n.id), ghost: [], down: faulted ? down : [], links, flows, util, flags, held, tags };
}
