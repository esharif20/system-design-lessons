// Arrival times and percentiles for the load generator.

// Poisson arrivals, in ms from the start: the same process the simulator draws its requests from.
export function arrivals(rate, seconds, seed) {
  const rng = mulberry32(seed);
  const out = [];
  for (let t = 0; ; ) {
    t += (-Math.log(1 - rng()) * 1000) / rate;
    if (t > seconds * 1000) return Float64Array.from(out);
    out.push(t);
  }
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function summary(values) {
  const xs = Float64Array.from(values).sort();
  if (!xs.length) return { n: 0, mean: 0, p50: 0, p99: 0, cv: 0 };
  const at = (q) => xs[Math.min(xs.length - 1, Math.ceil(q * xs.length) - 1)];
  const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length);
  const r = (v) => Number(v.toPrecision(5));
  return { n: xs.length, mean: r(mean), p50: r(at(0.5)), p99: r(at(0.99)), cv: r(sd / mean) };
}

// Open loop: each request is due at a time fixed in advance, whatever the replies do, and its latency
// counts from that time. With every connection busy it waits in line, first come first served, and
// the wait counts too. Nothing is left out because the system was slow (coordinated omission).
// `send(conn)` starts one request on a free connection and resolves when its reply is in.
export async function openLoop({ due, warmMs, conns, send, now = () => performance.now(), tick = setImmediate, drainMs = 60_000 }) {
  const latency = [];
  const held = []; // time the request kept its connection: the service time of one slot
  const late = []; // how far behind its own schedule the generator ran
  const free = [...conns];
  const line = [];
  let head = 0;
  let errors = 0;
  let firstError;
  let done = 0;
  let next = 0;
  const start = now();
  const end = due.length ? due[due.length - 1] : 0;
  const begin = (i) => {
    const conn = free.pop();
    const sent = now() - start;
    const finish = (err) => {
      const t = now() - start;
      done++;
      free.push(conn);
      if (err) {
        errors++;
        firstError ??= String(err.message ?? err);
      } else if (due[i] >= warmMs) {
        latency.push(t - due[i]);
        held.push(t - sent);
      }
      if (head < line.length) begin(line[head++]);
    };
    send(conn).then(() => finish(), finish);
  };
  await new Promise((resolve) => {
    // A spinning loop rather than timers, which fire only to the nearest millisecond.
    const loop = () => {
      const t = now() - start;
      while (next < due.length && due[next] <= t) {
        if (due[next] >= warmMs) late.push(t - due[next]);
        if (free.length) begin(next);
        else line.push(next);
        next++;
      }
      if (done === due.length || t > end + drainMs) resolve();
      else tick(loop);
    };
    loop();
  });
  return { latency: summary(latency), held: summary(held), late: summary(late), sent: next, errors, firstError, unfinished: due.length - done };
}

// Closed loop, for the most a server can take: every connection sends again as soon as it is answered.
// Says nothing about latency. An error stops the run.
export async function flatOut({ conns, warmMs, ms, send, now = () => performance.now() }) {
  const from = now() + warmMs;
  const until = from + ms;
  let done = 0;
  await Promise.all(conns.map(async (c) => {
    while (now() < until) {
      await send(c);
      const t = now();
      if (t >= from && t < until) done++;
    }
  }));
  return { perSecond: Math.round((done / ms) * 1000) };
}

// Why a full run should not start now, or null. Dry runs do not ask: their numbers mean nothing anyway.
export function whyNotNow(containers, load) {
  if (containers.length) return `other containers are running (${containers.join(", ")})`;
  return load > 3 ? `the load average is ${load.toFixed(1)}, and an idle machine is under 3` : null;
}
