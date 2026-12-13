// Queue lag on the test case's clock.
//
// A run is shortened by `f` to fit its request budget, and outages, bursts and retry waits shrink with
// it. Lag has two parts, and only one of them shrinks:
// - What grows with the clock: the time a message spends put back because a box is down, and the
//   standing line, which is the wait even the luckiest message near it had (a backlog that never
//   clears). These are divided by `f`.
// - What does not: handling the message, and a line that comes and goes. These stay as measured. Scaled
//   too, a healthy 18 ms would read as 8 s in a run of 5,000 requests.
export type LagSample = {
  op: string; // whose work it is
  t0: number; // when the message arrived, on the run's clock
  retryMs: number; // put back and waiting for another try
  // Waiting in line, by the line it stood in. A message can stand in two: the queue's, then the one
  // at the box its consumer called.
  waits: { line: string; ms: number }[];
  ms: number; // the whole lag
};

// A line is standing if it never cleared for this much of the run, on one side of the message or the other.
// Shorter, and a busy but sound queue starts to count in a short run; longer, and a brief peak reads low.
const STANDING = 1 / 10;
const EMPTY_MS = 1e-6;
const CHANCE = 4; // nearly three standard deviations: arrivals and handling times both vary
const MIN_SEEN = 5; // fewer messages than this in a stretch say nothing about the line

// For each wait (in time order), the least wait in the stretch that ends at it.
function leastBefore(t: number[], w: number[], stretch: number, from: number): number[] {
  const out = new Array<number>(t.length).fill(0);
  const q: number[] = []; // indexes of rising waits, the least first
  let head = 0;
  let first = 0;
  for (let i = 0; i < t.length; i++) {
    while (q.length > head && w[q[q.length - 1]] >= w[i]) q.pop();
    q.push(i);
    while (t[first] < t[i] - stretch) first++;
    while (q[head] < first) head++;
    // A line starts empty, so a stretch that reaches back past the start has seen it clear.
    if (t[i] - stretch >= from && i - first + 1 >= MIN_SEEN) out[i] = w[q[head]];
  }
  return out;
}

export function standing(t: number[], w: number[], runMs: number): number[] {
  const stretch = runMs * STANDING;
  const before = leastBefore(t, w, stretch, 0);
  // The same from the other side, on a clock that runs backwards from the end of the run.
  const after = leastBefore(t.map((x) => runMs - x).reverse(), [...w].reverse(), stretch, 0).reverse();
  // A short run can also end before an ordinary clump has cleared. Over n messages since the line was
  // last empty, chance alone moves the wait by about (that time) / sqrt(n). Only what is beyond that
  // counts, so a short run reads a growing backlog low rather than calling a sound queue late.
  let since = 0;
  let n = 0;
  return before.map((b, i) => {
    if (w[i] < EMPTY_MS) {
      since = t[i];
      n = 0;
      return 0;
    }
    n++;
    return Math.max(0, Math.max(b, after[i]) - (CHANCE * (t[i] - since)) / Math.sqrt(n));
  });
}

// Each sample's lag as the whole run would show it.
export function fullLengthLag(samples: LagSample[], f: number, runMs: number): number[] {
  if (f >= 1) return samples.map((s) => s.ms);
  const grow = 1 / f - 1;
  const out = samples.map((s) => s.ms + s.retryMs * grow);
  const lines = new Map<string, { i: number; t: number; ms: number }[]>();
  samples.forEach((s, i) => {
    for (const w of s.waits) {
      const list = lines.get(w.line);
      const x = { i, t: s.t0, ms: w.ms };
      if (list) list.push(x);
      else lines.set(w.line, [x]);
    }
  });
  for (const list of lines.values()) {
    list.sort((a, b) => a.t - b.t);
    standing(list.map((x) => x.t), list.map((x) => x.ms), runMs).forEach((ms, k) => (out[list[k].i] += ms * grow));
  }
  return out;
}
