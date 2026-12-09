// Closed forms for one queue with c servers. Exponential service gives M/M/c exactly (Erlang C);
// other service-time spreads use the Allen-Cunneen correction (1 + cs^2) / 2 on the queueing delay.

// Erlang B by the stable recursion B(0) = 1, B(n) = a B(n-1) / (n + a B(n-1)).
export function erlangB(c: number, a: number): number {
  let b = 1;
  for (let n = 1; n <= c; n++) b = (a * b) / (n + a * b);
  return b;
}

// Probability an arrival waits in M/M/c with offered load a = lambda * S (Erlangs), a < c.
export function erlangC(c: number, a: number): number {
  if (a <= 0) return 0;
  if (a >= c) return 1;
  const b = erlangB(c, a);
  return b / (1 - (a / c) * (1 - b));
}

export type StationInput = {
  lambdaPerS: number;
  meanMs: number; // mean service time of the mix arriving here
  cs2: number; // squared coefficient of variation of that mix (1 for exponential)
  servers: number;
  maxQueue?: number;
  windowS: [number, number]; // measured window, for the fluid estimate when saturated
};

export type Station = {
  rho: number; // lambda / (c mu)
  pWait: number;
  meanWaitMs: number;
  // Shape of the wait: below saturation an atom at zero plus an exponential tail; when saturated
  // either a full bounded queue (fixed wait, the rest rejected) or a backlog growing over the window.
  wait:
    | { kind: "tail"; pWait: number; tailMeanMs: number }
    | { kind: "fixed"; ms: number }
    | { kind: "uniform"; fromMs: number; toMs: number };
  blockProb: number; // share of arrivals rejected (bounded queue only)
  saturated: boolean;
};

export function station(s: StationInput): Station {
  const { lambdaPerS, meanMs, servers: c } = s;
  const a = (lambdaPerS * meanMs) / 1000;
  const rho = c > 0 ? a / c : 0;
  if (a <= 0 || meanMs <= 0) return { rho: 0, pWait: 0, meanWaitMs: 0, wait: { kind: "tail", pWait: 0, tailMeanMs: 0 }, blockProb: 0, saturated: false };
  if (rho < 1) {
    const pWait = erlangC(c, a);
    const theta = c / meanMs - lambdaPerS / 1000; // per ms
    const tailMeanMs = ((1 + s.cs2) / 2) / theta;
    return { rho, pWait, meanWaitMs: pWait * tailMeanMs, wait: { kind: "tail", pWait, tailMeanMs }, blockProb: 0, saturated: false };
  }
  if (s.maxQueue !== undefined) {
    // The queue stays full: admitted requests wait for maxQueue services spread over c workers.
    const ms = (s.maxQueue * meanMs) / c;
    return { rho, pWait: 1, meanWaitMs: ms, wait: { kind: "fixed", ms }, blockProb: 1 - 1 / rho, saturated: true };
  }
  // Fluid estimate: the backlog grows at lambda - c mu, so an arrival at time t waits (rho - 1) t.
  const [w, t] = s.windowS;
  const fromMs = (rho - 1) * w * 1000;
  const toMs = (rho - 1) * t * 1000;
  return { rho, pWait: 1, meanWaitMs: (fromMs + toMs) / 2, wait: { kind: "uniform", fromMs, toMs }, blockProb: 0, saturated: true };
}

// p-quantile of M/M/c response time (wait + exponential service), for cross-checks in tests.
export function mmcResponseQuantile(lambdaPerS: number, meanMs: number, c: number, q: number): number {
  const a = (lambdaPerS * meanMs) / 1000;
  const C = erlangC(c, a);
  const mu = 1 / meanMs;
  const theta = c * mu - lambdaPerS / 1000;
  const tail = (t: number) => {
    const hypo = Math.abs(theta - mu) < 1e-12 ? (1 + mu * t) * Math.exp(-mu * t) : (theta * Math.exp(-mu * t) - mu * Math.exp(-theta * t)) / (theta - mu);
    return (1 - C) * Math.exp(-mu * t) + C * hypo;
  };
  let lo = 0;
  let hi = meanMs;
  while (tail(hi) > 1 - q) hi *= 2;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (tail(mid) > 1 - q) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
