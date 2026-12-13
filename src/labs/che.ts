// Che's approximation: the share of reads an LRU cache answers, from its size and how popular the keys
// are, without replaying them. A key read at rate p stays held while it is read again within T, the time
// the cache takes to turn over, and T is the one where the keys held add up to the size.
// Che, Tung and Wang, "Hierarchical Web Caching Systems" (2002). che.test.ts holds it to our own LRU.
export type Keys = { keyspace: number; skew: number };

// Popularity falls smoothly, so past the first hundred ranks keys are taken in groups of a few per cent.
function ranks({ keyspace, skew }: Keys): { n: number; p: number }[] {
  const out: { n: number; p: number }[] = [];
  for (let from = 1; from <= keyspace; ) {
    const n = from <= 100 ? 1 : Math.min(keyspace - from + 1, Math.ceil(from * 0.03));
    out.push({ n, p: (from + (n - 1) / 2) ** -skew });
    from += n;
  }
  const all = out.reduce((t, g) => t + g.n * g.p, 0);
  return out.map((g) => ({ n: g.n, p: g.p / all }));
}

// The value of x, between low and high, where a rising f reaches y.
function solve(f: (x: number) => number, y: number, low: number, high: number, steps = 50): number {
  for (let i = 0; i < steps; i++) {
    const mid = (low + high) / 2;
    if (f(mid) < y) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

export function lruHitRate(keys: Keys, size: number): number {
  if (size >= keys.keyspace) return 1;
  if (size <= 0) return 0;
  const groups = ranks(keys);
  // Solved on a log scale: T runs from a handful of reads to many times the keyspace.
  const t = Math.exp(solve((x) => groups.reduce((sum, g) => sum + g.n * -Math.expm1(-g.p * Math.exp(x)), 0), size, 0, 60, 80));
  return groups.reduce((sum, g) => sum + g.n * g.p * -Math.expm1(-g.p * t), 0);
}

export type Picked = Keys & { size: number };
const PICKED_KEYS = 10_000;
// Keys for a cache whose hit rate is all anyone stated: it holds a tenth of them, and they are as skewed
// as that rate needs. Too low a rate for that even with no skew gets a smaller cache instead.
export function keysFor(rate: number): Picked {
  const tenth = PICKED_KEYS / 10;
  if (rate <= 0.1) return { keyspace: PICKED_KEYS, skew: 0, size: Math.round(PICKED_KEYS * Math.max(0, rate)) };
  return { keyspace: PICKED_KEYS, skew: Math.round(solve((s) => lruHitRate({ keyspace: PICKED_KEYS, skew: s }, tenth), Math.min(rate, 0.999), 0, 4, 24) * 1000) / 1000, size: tenth };
}

// The size that gives a rate, where the keys are known and the size is not.
export function sizeFor(keys: Keys, rate: number): number {
  if (rate <= 0) return 0;
  return Math.max(1, Math.min(keys.keyspace, Math.round(solve((s) => lruHitRate(keys, s), rate, 0, keys.keyspace, 24))));
}
