// The hero's scene: crowd -> load balancer -> app -> database, drawn by the scene kit. Every number on
// it comes from analyse() through miniSim.liveStats; nothing here computes a latency or a utilisation.
import type { Entity, Link, View } from "@/src/scene/types";
import { liveStats, type LiveStats } from "./miniSim";

// A staircase, so the same layout fills a 16:10 stage and a 4:5 one.
export const HERO_ENTITIES: Entity[] = [
  { id: "client", kind: "crowd", at: [0, 0], label: "Visitors", priority: 3 },
  { id: "lb", kind: "load_balancer", at: [6, 0.5], label: "Load balancer", priority: 1 },
  { id: "app", kind: "app_server", instances: 4, at: [6.3, 6.5], label: "App", priority: 2 },
  { id: "db", kind: "database", at: [12.5, 6.5], label: "Database", priority: 4 },
];

export const HERO_LINKS: Link[] = [
  { id: "e1", from: "client", to: "lb", ops: ["read"] },
  { id: "e2", from: "lb", to: "app", ops: ["read"] },
  { id: "e3", from: "app", to: "db", ops: ["read"] },
];

export const HERO_SHOW = HERO_ENTITIES.map((e) => e.id);

// The view the stage draws at this load. Stats default to the engine's answer for `rps`.
export function heroView(rps: number, stats: LiveStats = liveStats(rps)): View {
  const hot = stats.saturated;
  return {
    show: HERO_SHOW,
    ghost: [],
    links: { e1: "active", e2: "active", e3: "active" },
    flows: HERO_LINKS.map((l) => ({ link: l.id, op: "read" as const, perSecond: rps })),
    util: { lb: stats.util.lb ?? 0, app: stats.util.app ?? 0, db: stats.util.db ?? 0 },
    flags: hot ? [{ at: "db", text: "Over capacity", level: "bad" as const }] : [],
    held: {},
    tags: { client: `${rps}/s` },
  };
}

export const fmtMs = (ms: number) => (ms >= 10_000 ? `${Math.round(ms / 1000)} s` : ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);
