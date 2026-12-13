// The "Run for real" replay on the learner's own board: a frame at time t (0 to 1) built from a
// DesignRun. Request dots ride each edge at its measured rate, caches show their hit share, a queue
// fills its slots as its real backlog grows, and a store's arrivals fill its capacity bar.
import type { DesignGraph } from "@/src/contracts";
import type { Flag, LinkStyle, View } from "@/src/scene/types";
import { FAULT_AT, type DesignRun, type NodeRun } from "./run";

const QUEUE_SLOTS = 5; // the scene kit's queue block (src/scene/primitives/entity.tsx)
const pct = (r: number) => `${Math.round(r * 100)}%`;
const per = (r: number) => (r >= 100 ? Math.round(r).toLocaleString("en-GB") : r >= 10 ? r.toFixed(0) : r.toFixed(1));
const arrivals = (n: NodeRun, after: boolean) => {
  const a = after && n.after ? n.after.arrived : n.arrived;
  return a.reads + a.writes;
};

// The queue's backlog at replay time t, from its per-second samples.
export function lagAt(n: NodeRun, t: number): number {
  const lag = n.queue?.lag ?? [];
  if (!lag.length) return 0;
  return lag[Math.min(lag.length - 1, Math.floor(t * (lag.length - 1)))];
}

export function designFrame(graph: DesignGraph, run: DesignRun, t: number): View {
  const after = !!run.fault && t >= FAULT_AT;
  const byId = new Map(run.nodes.map((n) => [n.id, n]));
  const util: Record<string, number> = {};
  const tags: Record<string, string> = {};
  const flags: Flag[] = [];
  const held: Record<string, number> = {};
  const queueFill: Record<string, number> = {};
  const down: string[] = [];
  for (const n of run.nodes) {
    if (n.type === "client") continue;
    if (after && n.down) {
      down.push(n.id);
      flags.push({ at: n.id, text: "down", level: "bad" });
      continue;
    }
    const a = arrivals(n, after);
    if (n.cache) {
      tags[n.id] = `${pct(n.cache.hitRate)} hits`;
      if (n.cache.hitRate + 0.05 < n.cache.modelHitRate) flags.push({ at: n.id, text: `${pct(n.cache.hitRate)} hits, model said ${pct(n.cache.modelHitRate)}`, level: "warn" });
    } else if (n.queue) {
      const lag = lagAt(n, t);
      const peak = Math.max(1, ...n.queue.lag);
      queueFill[n.id] = n.queue.growing ? Math.max(1, Math.round((lag / peak) * QUEUE_SLOTS)) : 0;
      tags[n.id] = `lag ${Math.round(lag).toLocaleString("en-GB")}`;
      if (n.queue.growing && t > 0.5) flags.push({ at: n.id, text: "falling behind", level: "bad" });
    }
    if (n.capacity !== undefined && n.capacity > 0) {
      const u = a / n.capacity;
      util[n.id] = u;
      const no = (after && n.after ? n.after.refused : n.refused) ?? 0;
      if (n.limit) tags[n.id] = no > 0 ? `${per(no)}/s refused` : "within its limit";
      else if (!n.cache) tags[n.id] = `${per(a)}/s of ${per(n.capacity)}`;
      if (u >= 1) {
        flags.push({ at: n.id, text: "over capacity", level: "bad" });
        held[n.id] = Math.min(8, Math.ceil((u - 1) * 10) + 1);
      }
    }
  }
  const links: Record<string, LinkStyle> = {};
  const flows: View["flows"] = [];
  const rates = after ? run.edges : run.edgesBefore;
  for (const e of graph.edges) {
    const cut = after && (down.includes(e.from) || down.includes(e.to));
    const r = rates[e.id] ?? 0;
    links[e.id] = cut ? "cut" : r > 0 ? (e.async ? "async" : "active") : "idle";
    if (cut || r <= 0) continue;
    const to = byId.get(e.to);
    const over = (util[e.to] ?? 0) >= 1;
    flows.push({ link: e.id, op: over ? "fail" : to?.arrived.writes && !to.arrived.reads ? "write" : "read", perSecond: r });
    // A cache's hits come straight back along the edge that asked: the lit replies.
    if (to?.cache) flows.push({ link: e.id, op: "reply", perSecond: r * to.cache.hitRate });
  }
  return { show: graph.nodes.map((n) => n.id), ghost: [], down, links, flows, util, flags, held, queueFill, tags };
}
