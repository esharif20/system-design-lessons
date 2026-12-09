// The hero's scene: crowd -> load balancer -> app -> database, drawn by the scene kit. Every number on
// it comes from analyse() through miniSim.liveStats; nothing here computes a latency or a utilisation.
import type { Entity, Link, View } from "@/src/scene/types";
import { RPS_RANGE, liveStats, type LiveStats } from "./miniSim";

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

// Packets are illustrative (the chips carry the real numbers), and the scene kit draws log10(perSecond)
// packets a second, which barely moves across 40 to 240 req/s. So the hero hands it a rate that spreads
// the slider over 1.5 to 8 packets a second: the stream visibly thickens as the load goes up.
export const packetRate = (rps: number): number => {
  const t = Math.min(1, Math.max(0, (rps - RPS_RANGE.min) / (RPS_RANGE.max - RPS_RANGE.min)));
  return 10 ** (1.5 + t * 6.5);
};

// The view the stage draws at this load. Stats default to the engine's answer for `rps`.
// Past capacity the database serves only rps / utilisation, so its link thins out while the requests
// it cannot take pile up as queued squares in front of it, more the further over it is.
export function heroView(rps: number, stats: LiveStats = liveStats(rps)): View {
  const hot = stats.saturated;
  const db = stats.util.db ?? 0;
  const served = hot ? rps / db : rps;
  return {
    show: HERO_SHOW,
    ghost: [],
    links: { e1: "active", e2: "active", e3: "active" },
    flows: HERO_LINKS.map((l) => ({ link: l.id, op: "read" as const, perSecond: packetRate(l.id === "e3" ? served : rps) })),
    util: { lb: stats.util.lb ?? 0, app: stats.util.app ?? 0, db: stats.util.db ?? 0 },
    flags: hot ? [{ at: "db", text: "Over capacity", level: "bad" as const }] : [],
    held: hot ? { db: Math.min(8, Math.max(1, Math.ceil((db - 1) * 8))) } : {},
    tags: {},
  };
}

export const fmtMs = (ms: number) => (ms >= 10_000 ? `${Math.round(ms / 1000)} s` : ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);
