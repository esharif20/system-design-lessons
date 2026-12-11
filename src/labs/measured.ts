// The hand-off from a cache lab run to the simulator. The model's hit rate is an assumption; the lab
// measures one for the learner's size and policy. Nothing changes until the learner asks for it, so a
// design's default run stays exactly as the simulator would make it.
import type { GraphNode } from "@/src/contracts";
import { getProfile } from "@/src/sim";
import { POLICIES, type CacheInput, type Policy } from "./cache";

export type CacheTraffic = { keyspace: number; skew: number; shiftEvery?: number };
// Graph params are numbers only (graph.ts), so a policy lives in the lab's state, not on the node.
type CacheParams = { hitRate?: number; capacityKeys?: number; policy?: unknown };

// 200,000 requests replay in about 30 ms in a Worker, so a control change answers well inside 0.2 s.
export const LAB_REQUESTS = 200_000;
export const DEFAULT_SHARE = 0.1; // a cache with no size set holds a tenth of the keys

const paramsOf = (node: GraphNode) => (node.params ?? {}) as CacheParams;

// The rate the simulator uses for this node: its own hitRate, else the profile's typical figure.
export function modelHitRate(node: GraphNode): number {
  const set = paramsOf(node).hitRate;
  if (set !== undefined) return set;
  return getProfile(node.type, node.profile).hitRate?.typical ?? 0;
}

export function labInput(traffic: CacheTraffic, node: GraphNode | null, seed = 1, over: Partial<Pick<CacheInput, "capacity" | "policy">> = {}): CacheInput {
  const p = node ? paramsOf(node) : {};
  const capacity = over.capacity ?? p.capacityKeys ?? Math.max(1, Math.round(traffic.keyspace * DEFAULT_SHARE));
  const policy = over.policy ?? (POLICIES.includes(p.policy as Policy) ? (p.policy as Policy) : "lru");
  return { policy, capacity: Math.min(capacity, traffic.keyspace), keyspace: traffic.keyspace, skew: traffic.skew, requests: LAB_REQUESTS, seed, shiftEvery: traffic.shiftEvery };
}

// Three decimals: the simulator's hitRate is a share, and a 0.1-point change is below what a seeded
// 100,000-request window can tell apart.
export const roundRate = (r: number) => Math.round(r * 1000) / 1000;

// The params "Use measured" writes: the measured rate, with the size that produced it.
export function useMeasured(params: Record<string, number> | undefined, run: Pick<CacheInput, "capacity">, hitRate: number): Record<string, number> {
  return { ...(params ?? {}), hitRate: roundRate(hitRate), capacityKeys: run.capacity };
}

// Which nodes carry a measured rate, per board, so the inspector and run results can say so. A rate
// the learner then edits by hand is no longer measured.
const storeKey = (board: string) => `lab:measured:${board}`;
type Store = Pick<Storage, "getItem" | "setItem">;

function read(store: Store, board: string): Record<string, number> {
  try {
    const v = JSON.parse(store.getItem(storeKey(board)) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function markMeasured(store: Store, board: string, nodeId: string, hitRate: number) {
  store.setItem(storeKey(board), JSON.stringify({ ...read(store, board), [nodeId]: roundRate(hitRate) }));
}

export function isMeasured(store: Store, board: string, node: GraphNode): boolean {
  const rate = read(store, board)[node.id];
  return rate !== undefined && paramsOf(node).hitRate === rate;
}

// How the model's figure and the measured one read side by side.
export const pct = (r: number) => `${Math.round(r * 100)}%`;
export function compareLine(model: number, measured: number, run: Pick<CacheInput, "policy">) {
  return `Model assumed ${pct(model)}; measured ${pct(measured)} with your size and ${run.policy.toUpperCase()}.`;
}
