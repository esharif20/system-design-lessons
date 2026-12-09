// Seeded random numbers shared by every layer. mulberry32 is small, fast and gives the same stream in
// the browser, a Worker and Node. Each purpose (arrivals, one node's service times, ...) gets its own
// stream derived from the seed and a key, so changing one part of a design leaves the random numbers
// of the other parts alone (common random numbers make design comparisons fairer).

export type Rng = () => number; // uniform on [0, 1)

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// FNV-1a followed by a murmur3 finaliser, so nearby keys land far apart.
export function hash32(s: string, seed = 0): number {
  let h = (0x811c9dc5 ^ seed) >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

export function stream(seed: number, key: string): Rng {
  return mulberry32(hash32(key, Math.imul(seed >>> 0, 0x9e3779b1) ^ 0x5bd1e995));
}

export const exponential = (rng: Rng, mean: number) => -Math.log(1 - rng()) * mean;

export function normal(rng: Rng): number {
  const u = 1 - rng(); // (0, 1]
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Lognormal with the given mean and coefficient of variation (sd / mean).
export function lognormal(rng: Rng, mean: number, cv: number): number {
  const s2 = Math.log(1 + cv * cv);
  return Math.exp(Math.log(mean) - s2 / 2 + Math.sqrt(s2) * normal(rng));
}

// Service time draw: cv 1 means exponential (the M/M/c assumption), anything else lognormal.
export const serviceDraw = (rng: Rng, mean: number, cv: number) =>
  mean <= 0 ? 0 : cv === 1 ? exponential(rng, mean) : lognormal(rng, mean, cv);

// Triangular on [low, high] with mode `mode`: the Monte Carlo layer samples catalogue ranges with it.
export function triangular(rng: Rng, low: number, mode: number, high: number): number {
  if (high <= low) return low;
  const u = rng();
  const f = (mode - low) / (high - low);
  return u < f ? low + Math.sqrt(u * (high - low) * (mode - low)) : high - Math.sqrt((1 - u) * (high - low) * (high - mode));
}
