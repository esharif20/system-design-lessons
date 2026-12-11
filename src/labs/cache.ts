// Cache lab core: real eviction algorithms over a seeded Zipf key stream. It is the real algorithm,
// not a real server (Redis and Valkey only approximate LRU and LFU by sampling:
// https://redis.io/docs/latest/develop/reference/eviction/).
import { mulberry32 } from "@/src/sim/rng";

export const POLICIES = ["lru", "lfu", "fifo"] as const;
export type Policy = (typeof POLICIES)[number];

export type CacheInput = {
  policy: Policy;
  capacity: number; // keys held
  keyspace: number; // distinct keys in the traffic
  skew: number; // Zipf s; 0 is uniform
  requests: number;
  seed: number;
  // Every this many requests the popular keys move to new ones, so counts from the old ones mislead.
  shiftEvery?: number;
};
export type CacheResult = {
  hitRate: number; // over the requests after warm-up
  hits: number;
  measured: number;
  evictions: number; // over the whole run, warm-up included
};

export const CACHE_LIMITS = { keyspace: 1_000_000, requests: 5_000_000, skew: 4 } as const;

// A shift moves rank r to key (r + epoch x stride) mod keyspace. The stride is near the golden ratio
// of the keyspace, so each epoch's hot keys land far from every earlier epoch's.
export const shiftStride = (keyspace: number) => Math.max(1, Math.floor(keyspace * 0.381966));

export function zipfKeys(keyspace: number, skew: number, requests: number, seed: number, shiftEvery?: number): Int32Array {
  const cdf = new Float64Array(keyspace);
  let total = 0;
  for (let i = 0; i < keyspace; i++) cdf[i] = total += 1 / (i + 1) ** skew;
  const rng = mulberry32(seed);
  const keys = new Int32Array(requests);
  const stride = shiftStride(keyspace);
  for (let r = 0; r < requests; r++) {
    const u = rng() * total;
    let lo = 0;
    let hi = keyspace - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid] > u) hi = mid;
      else lo = mid + 1;
    }
    keys[r] = shiftEvery ? (lo + Math.floor(r / shiftEvery) * stride) % keyspace : lo;
  }
  return keys;
}

// A cache answers one question per request: was the key held? On a miss it admits the key, evicting
// first when full.
type Cache = { access(key: number): boolean; evictions: number };

// Recency lists as arrays indexed by key, so every operation is O(1) with no allocation. -1 ends a list.
function lists(keyspace: number, count: number) {
  const prev = new Int32Array(keyspace);
  const next = new Int32Array(keyspace);
  const head = new Int32Array(count).fill(-1); // most recent
  const tail = new Int32Array(count).fill(-1); // least recent
  return {
    tail,
    push(l: number, k: number) {
      prev[k] = -1;
      next[k] = head[l];
      if (head[l] >= 0) prev[head[l]] = k;
      else tail[l] = k;
      head[l] = k;
    },
    remove(l: number, k: number) {
      if (prev[k] >= 0) next[prev[k]] = next[k];
      else head[l] = next[k];
      if (next[k] >= 0) prev[next[k]] = prev[k];
      else tail[l] = prev[k];
    },
  };
}

// FIFO is LRU that does not move a key when it is read.
function queueCache(capacity: number, keyspace: number, touch: boolean): Cache {
  const q = lists(keyspace, 1);
  const held = new Uint8Array(keyspace);
  let size = 0;
  return {
    evictions: 0,
    access(k) {
      if (held[k]) {
        if (touch) {
          q.remove(0, k);
          q.push(0, k);
        }
        return true;
      }
      if (size === capacity) {
        const old = q.tail[0];
        q.remove(0, old);
        held[old] = 0;
        this.evictions++;
      } else size++;
      held[k] = 1;
      q.push(0, k);
      return false;
    },
  };
}

// Exact LFU: evicts the held key with the fewest reads, the least recently used among ties. A count is
// forgotten on eviction and never ages. One list per count; counts stop at LFU_MAX to bound memory
// (keys that hot are never the minimum in practice).
const LFU_MAX = 65_535;
function lfuCache(capacity: number, keyspace: number): Cache {
  const q = lists(keyspace, LFU_MAX + 1);
  const freq = new Int32Array(keyspace); // 0 = not held
  let size = 0;
  let min = 1;
  return {
    evictions: 0,
    access(k) {
      const f = freq[k];
      if (f) {
        const g = Math.min(f + 1, LFU_MAX);
        q.remove(f, k);
        q.push(g, k);
        freq[k] = g;
        if (f === min && q.tail[f] < 0) min = g;
        return true;
      }
      if (size === capacity) {
        const old = q.tail[min];
        q.remove(min, old);
        freq[old] = 0;
        this.evictions++;
      } else size++;
      freq[k] = 1;
      min = 1;
      q.push(1, k);
      return false;
    },
  };
}

// Exported for the design runner (src/labs/design), which needs each request's hit or miss to route it.
export type { Cache };
export const make = (p: Policy, capacity: number, keyspace: number): Cache =>
  p === "lfu" ? lfuCache(capacity, keyspace) : queueCache(capacity, keyspace, p === "lru");

// Replays a key stream; the first `warmup` requests fill the cache and are not scored.
export function replay(policy: Policy, capacity: number, keyspace: number, keys: ArrayLike<number>, warmup: number): CacheResult {
  return trace(policy, capacity, keyspace, keys, warmup, 0).result;
}

// What the live view plays back: the run cut into `points` equal windows. For each window, its own
// hit rate, the evictions so far, and the hit (1) or miss (0) of its last STRIP requests.
export const STRIP = 48;
export type CacheTrace = { result: CacheResult; windowHitRate: number[]; evictionsSoFar: number[]; strips: Uint8Array };

export function trace(policy: Policy, capacity: number, keyspace: number, keys: ArrayLike<number>, warmup: number, points: number): CacheTrace {
  const cache = make(policy, Math.min(capacity, keyspace), keyspace);
  const n = keys.length;
  const windows = Math.min(points, n);
  const windowHitRate: number[] = [];
  const evictionsSoFar: number[] = [];
  const strips = new Uint8Array(windows * STRIP);
  let hits = 0;
  let inWindow = 0;
  let start = 0;
  for (let i = 0, w = 0; i < n; i++) {
    const hit = cache.access(keys[i]);
    if (hit) {
      inWindow++;
      if (i >= warmup) hits++;
    }
    if (!windows) continue;
    const end = Math.floor(((w + 1) * n) / windows);
    const slot = i - (end - STRIP);
    if (slot >= 0) strips[w * STRIP + slot] = hit ? 1 : 0;
    if (i === end - 1) {
      windowHitRate.push(inWindow / (end - start));
      evictionsSoFar.push(cache.evictions);
      inWindow = 0;
      start = end;
      w++;
    }
  }
  const measured = Math.max(0, n - warmup);
  return { result: { hitRate: measured ? hits / measured : 0, hits, measured, evictions: cache.evictions }, windowHitRate, evictionsSoFar, strips };
}

function check(input: CacheInput) {
  const { capacity, keyspace, skew, requests, shiftEvery } = input;
  const int = (name: string, v: number, max: number) => {
    if (!Number.isInteger(v) || v < 1 || v > max) throw new RangeError(`${name} must be a whole number from 1 to ${max}`);
  };
  int("keyspace", keyspace, CACHE_LIMITS.keyspace);
  int("capacity", capacity, CACHE_LIMITS.keyspace);
  int("requests", requests, CACHE_LIMITS.requests);
  if (!(skew >= 0 && skew <= CACHE_LIMITS.skew)) throw new RangeError(`skew must be from 0 to ${CACHE_LIMITS.skew}`);
  if (shiftEvery !== undefined) int("shiftEvery", shiftEvery, CACHE_LIMITS.requests);
}

// The first half of the requests is the warm-up.
export function runCache(input: CacheInput): CacheResult {
  return traceCache(input, 0).result;
}

export function traceCache(input: CacheInput, points: number): CacheTrace {
  check(input);
  const { policy, capacity, keyspace, skew, requests, seed, shiftEvery } = input;
  return trace(policy, capacity, keyspace, zipfKeys(keyspace, skew, requests, seed, shiftEvery), Math.floor(requests / 2), points);
}
