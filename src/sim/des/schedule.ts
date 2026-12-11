// The arrival rate over time for a test case with a schedule (GH-96). Between breakpoints every
// operation's rate is linear in time, so the total's maximum on a piece is at one of its ends: that
// bound drives thinning (Lewis and Shedler 1979) without wasting many draws.
import type { TestCase } from "@/src/contracts";
import { exponential, type Rng } from "../rng";

export type Piece = { from: number; to: number; a: number[]; b: number[] }; // per-op rate per ms at from and to
export type Timeline = { pieces: Piece[]; expected: number; warnings: string[] };

type Seg = { from: number; to: number; rps: number; toRps: number; op?: number };

// Rates in requests per ms on the simulated clock; f scales the test case's clock (see SIM_LIMITS).
export function buildTimeline(tc: TestCase, f: number): Timeline {
  const load = tc.load;
  const names = load.operations.map((o) => o.name);
  const shares = load.operations.map((o) => o.share);
  const warnings: string[] = [];
  const end = load.durationS * f * 1000;
  const segs: Seg[] = [];
  for (const s of tc.schedule ?? []) {
    const op = s.op === undefined ? undefined : names.indexOf(s.op);
    if (op === -1) {
      warnings.push(`ignored schedule step: unknown operation ${s.op}`);
      continue;
    }
    segs.push({ from: s.atS * f * 1000, to: (s.atS + s.durationS) * f * 1000, rps: s.rps, toRps: s.toRps ?? s.rps, op });
  }
  const burst = load.burst ? { from: load.burst.atS * f * 1000, to: (load.burst.atS + load.burst.durationS) * f * 1000, m: load.burst.multiplier } : undefined;

  // Per-op rate per second at simulated time t, given the segments in force (`at` decides which).
  const rateAt = (op: number, t: number, at: number) => {
    let r = load.rps * shares[op];
    for (const s of segs) {
      if (at < s.from || at >= s.to || (s.op !== undefined && s.op !== op)) continue;
      const k = s.to > s.from ? Math.min(1, Math.max(0, (t - s.from) / (s.to - s.from))) : 0;
      r = (s.rps + (s.toRps - s.rps) * k) * (s.op === undefined ? shares[op] : 1);
    }
    if (burst && at >= burst.from && at < burst.to) r *= burst.m;
    return r / 1000;
  };

  const cuts = new Set<number>([0, end]);
  for (const s of segs) for (const t of [s.from, s.to]) if (t > 0 && t < end) cuts.add(t);
  if (burst) for (const t of [burst.from, burst.to]) if (t > 0 && t < end) cuts.add(t);
  const ts = [...cuts].sort((x, y) => x - y);
  const pieces: Piece[] = [];
  let expected = 0;
  for (let i = 0; i + 1 < ts.length; i++) {
    const from = ts[i];
    const to = ts[i + 1];
    const mid = (from + to) / 2;
    const a = names.map((_, o) => rateAt(o, from, mid));
    const b = names.map((_, o) => rateAt(o, to, mid));
    pieces.push({ from, to, a, b });
    expected += ((sum(a) + sum(b)) / 2) * (to - from);
  }
  return { pieces, expected, warnings };
}

const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

// Per-op rates per ms at t, linear within the piece.
export function ratesAt(p: Piece, t: number): number[] {
  const k = p.to > p.from ? (t - p.from) / (p.to - p.from) : 0;
  return p.a.map((a, i) => a + (p.b[i] - a) * k);
}

// The next arrival after t, or Infinity past the end. `pi` is the piece to search from (arrivals
// move forward, so the caller keeps it).
export function nextScheduled(pieces: Piece[], t: number, rng: Rng, thin: Rng, pi: { i: number }): number {
  while (pi.i < pieces.length) {
    const p = pieces[pi.i];
    if (t < p.from) t = p.from;
    const max = Math.max(sum(p.a), sum(p.b));
    if (max <= 0) {
      pi.i++;
      continue;
    }
    for (;;) {
      t += exponential(rng, 1 / max);
      if (t >= p.to) break;
      if (thin() * max < sum(ratesAt(p, t))) return t;
    }
    t = p.to;
    pi.i++;
  }
  return Infinity;
}

// The operation of an arrival at t, in proportion to the rates in force.
export function pickScheduled(p: Piece, t: number, r: number): number {
  const rates = ratesAt(p, t);
  let x = r * sum(rates);
  for (let i = 0; i < rates.length; i++) {
    if (x < rates[i]) return i;
    x -= rates[i];
  }
  return rates.length - 1;
}

// Nice window widths, so the timeline reads in whole seconds or minutes, at most ~120 windows.
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
export function windowFor(durationS: number): number {
  for (const s of STEPS) if (durationS / s <= 120) return s;
  return Math.ceil(durationS / 120 / 3600) * 3600;
}
