// Latency distributions on a lattice, for the analytical layer. Mass k sits at k * dt and holds the
// probability of [(k - 0.5) dt, (k + 0.5) dt). The last point absorbs anything beyond the grid.
// Series calls convolve, parallel calls take the maximum (independence assumed), branches mix.
// Quantiles read the exact CDF at bin edges and interpolate inside a bin, so a single exponential
// keeps its closed-form percentiles to well under 1%.

export type Grid = { dt: number; n: number };
export type Dist = Float64Array; // masses; may be shorter than grid.n (trailing zeros trimmed)

const EPS = 1e-13;

function trim(m: Float64Array): Float64Array {
  let end = m.length;
  while (end > 1 && m[end - 1] < EPS) end--;
  return end === m.length ? m : m.slice(0, end);
}

export function delta(grid: Grid, t: number): Dist {
  const k = Math.min(grid.n - 1, Math.max(0, Math.round(t / grid.dt)));
  const m = new Float64Array(k + 1);
  m[k] = 1;
  return m;
}

// From a CDF on [0, inf). `weight` scales the result (for mixtures built directly).
export function fromCdf(grid: Grid, cdf: (t: number) => number, weight = 1): Dist {
  const m = new Float64Array(grid.n);
  let prev = 0;
  for (let k = 0; k < grid.n - 1; k++) {
    const c = cdf((k + 0.5) * grid.dt);
    m[k] = (c - prev) * weight;
    prev = c;
    if (1 - c < EPS) return trim(m);
  }
  m[grid.n - 1] = (1 - prev) * weight;
  return trim(m);
}

export const exponentialDist = (grid: Grid, mean: number): Dist =>
  mean <= 0 ? delta(grid, 0) : fromCdf(grid, (t) => 1 - Math.exp(-t / mean));

export function lognormalDist(grid: Grid, mean: number, cv: number): Dist {
  if (mean <= 0) return delta(grid, 0);
  const s2 = Math.log(1 + cv * cv);
  const mu = Math.log(mean) - s2 / 2;
  const s = Math.sqrt(s2);
  return fromCdf(grid, (t) => (t <= 0 ? 0 : 0.5 * (1 + erf((Math.log(t) - mu) / (s * Math.SQRT2)))));
}

export const serviceDist = (grid: Grid, mean: number, cv: number): Dist =>
  cv === 1 ? exponentialDist(grid, mean) : lognormalDist(grid, mean, cv);

export function uniformDist(grid: Grid, a: number, b: number): Dist {
  if (b - a < grid.dt) return delta(grid, (a + b) / 2);
  return fromCdf(grid, (t) => (t <= a ? 0 : t >= b ? 1 : (t - a) / (b - a)));
}

// Queueing delay: no wait with probability 1 - pWait, otherwise exponential with mean tailMean.
export function waitDist(grid: Grid, pWait: number, tailMean: number): Dist {
  if (pWait <= 0 || tailMean <= 0) return delta(grid, 0);
  return fromCdf(grid, (t) => 1 - pWait * Math.exp(-t / tailMean));
}

export function convolve(grid: Grid, a: Dist, b: Dist): Dist {
  const len = Math.min(grid.n, a.length + b.length - 1);
  const m = new Float64Array(len);
  for (let i = 0; i < a.length; i++) {
    const ai = a[i];
    if (ai === 0) continue;
    const lim = Math.min(b.length, len - i);
    for (let j = 0; j < lim; j++) m[i + j] += ai * b[j];
    for (let j = lim; j < b.length; j++) m[len - 1] += ai * b[j];
  }
  return trim(m);
}

export function shift(grid: Grid, a: Dist, t: number): Dist {
  const k = Math.round(t / grid.dt);
  if (k <= 0) return a;
  return convolve(grid, a, delta(grid, t));
}

function cdfOf(a: Dist, len: number): Float64Array {
  const c = new Float64Array(len);
  let s = 0;
  for (let i = 0; i < len; i++) {
    s += i < a.length ? a[i] : 0;
    c[i] = s;
  }
  return c;
}

// Maximum of independent normalised distributions.
export function maxOf(parts: Dist[]): Dist {
  if (parts.length === 1) return parts[0];
  const len = Math.max(...parts.map((p) => p.length));
  const c = new Float64Array(len).fill(1);
  for (const p of parts) {
    const pc = cdfOf(p, len);
    for (let i = 0; i < len; i++) c[i] *= pc[i];
  }
  const m = new Float64Array(len);
  let prev = 0;
  for (let i = 0; i < len; i++) {
    m[i] = c[i] - prev;
    prev = c[i];
  }
  return trim(m);
}

// The maximum of k independent copies: CDF^k.
export function maxOfCopies(a: Dist, k: number): Dist {
  if (k <= 1) return a;
  const c = cdfOf(a, a.length);
  const m = new Float64Array(a.length);
  let prev = 0;
  for (let i = 0; i < a.length; i++) {
    const v = Math.pow(c[i], k);
    m[i] = v - prev;
    prev = v;
  }
  return trim(m);
}

export function mix(parts: [number, Dist][]): Dist {
  const len = Math.max(1, ...parts.filter(([w]) => w !== 0).map(([, d]) => d.length));
  const m = new Float64Array(len);
  for (const [w, d] of parts) if (w !== 0) for (let i = 0; i < d.length; i++) m[i] += w * d[i];
  return trim(m);
}

export const total = (a: Dist) => a.reduce((s, v) => s + v, 0);

export function normalise(a: Dist): Dist {
  const t = total(a);
  return t > 0 ? a.map((v) => v / t) : a;
}

export function mean(grid: Grid, a: Dist): number {
  let s = 0;
  let w = 0;
  for (let i = 0; i < a.length; i++) {
    s += i * a[i];
    w += a[i];
  }
  return w > 0 ? (s / w) * grid.dt : 0;
}

export function secondMoment(grid: Grid, a: Dist): number {
  let s = 0;
  let w = 0;
  for (let i = 0; i < a.length; i++) {
    s += i * i * a[i];
    w += a[i];
  }
  return w > 0 ? (s / w) * grid.dt * grid.dt : 0;
}

export function quantile(grid: Grid, a: Dist, q: number): number {
  const t = total(a);
  if (t <= 0) return 0;
  const target = q * t;
  let cum = 0;
  for (let i = 0; i < a.length; i++) {
    if (cum + a[i] >= target && a[i] > 0) {
      const lo = Math.max(0, (i - 0.5) * grid.dt);
      const hi = (i + 0.5) * grid.dt;
      return lo + ((target - cum) / a[i]) * (hi - lo);
    }
    cum += a[i];
  }
  return (a.length - 1) * grid.dt;
}

// Re-express a distribution on another grid (nearest point).
export function rebin(from: Grid, a: Dist, to: Grid): Dist {
  const m = new Float64Array(to.n);
  for (let i = 0; i < a.length; i++) if (a[i] > 0) m[Math.min(to.n - 1, Math.round((i * from.dt) / to.dt))] += a[i];
  return trim(m);
}

// Abramowitz and Stegun 7.1.26: absolute error below 1.5e-7, plenty for latency percentiles.
export function erf(x: number): number {
  const s = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
  return s * y;
}
