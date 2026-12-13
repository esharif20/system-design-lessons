// Queue lab core: a small partitioned, append-only log with one consumer group, run in fixed 10 ms
// steps from a seed. It follows Kafka's rules (one consumer per partition, offsets committed after the
// work, so delivery is at least once; a rebalance stops the group) but it is not Kafka: there are no
// brokers, replicas or batches. Everything the learner does mid-run is an event with a time, so the
// same settings and events always give the same run, and adding an event never changes the past.
import { hash32, stream } from "@/src/sim/rng";

export type Assignor = "range" | "roundrobin";

export type QueueSettings = {
  partitions: number;
  consumers: number;
  rate: number; // messages produced a second
  processMs: number; // one consumer's time for one message
  assignor: Assignor;
  hot: boolean; // one key takes HOT_SHARE of the messages
  dlq: boolean; // give up on a failing message after MAX_TRIES and set it aside
  keys?: number; // distinct keys in the messages; KEYS when left out
  backlog: number; // messages already waiting at the start, spread over the partitions
};

export type QueueEvent =
  | { at: number; kind: "kill" | "add" }
  | { at: number; kind: "poison"; partition?: number }
  | { at: number; kind: "hot" | "dlq"; on: boolean };

export const TICK_MS = 10;
export const SAMPLE_MS = 100;
export const COMMIT_MS = 500;
export const DETECT_MS = 1500; // missed heartbeats before the group notices a dead consumer
export const REBALANCE_MS = 1000; // every consumer stops while partitions are handed out again
export const RETRY_MS = 200;
export const MAX_TRIES = 3;
export const HOT_SHARE = 0.7;
const KEYS = 1000;
export const HOT_KEY = 7;

export const QUEUE_LIMITS = { partitions: 12, consumers: 12, rate: 1000, processMs: 100, seconds: 600 } as const;

export type QueueSample = {
  t: number; // seconds
  ends: number[]; // log end offset per partition
  committed: number[];
  lag: number[]; // end minus committed, as Kafka counts it
  waiting: number; // messages not yet read, over every partition: lag without the reads not yet committed
  owner: number[]; // consumer id per partition, -1 for none
  stuck: boolean[]; // the next message to be read here keeps failing
  consumers: { id: number; alive: boolean }[];
  rebalancing: boolean;
  throughput: number; // messages finished a second, over the last second
  p50: number; // ms from produced to processed, over the last two seconds
  p99: number;
  duplicates: number;
  dlq: number;
  hot: boolean;
  dlqOn: boolean;
};

export type QueueResult = {
  settings: QueueSettings;
  seconds: number;
  samples: QueueSample[];
  produced: number;
  processed: number; // each message once
  duplicates: number;
  dlq: number;
  lag: number[];
  totalLag: number;
  p50: number;
  p99: number;
  rebalances: number;
  pausedMs: number;
  idle: number; // consumers alive at the end with no partition
  drainedAt: number | null; // first second after which the group stays within one second of the producers
};

export function partitionOf(key: number, partitions: number): number {
  return hash32(`k${key}`) % partitions;
}

// Which consumer owns each partition. `ids` are the group's members in join order.
export function assign(partitions: number, ids: number[], assignor: Assignor): number[] {
  const out = new Array<number>(partitions).fill(-1);
  const n = ids.length;
  if (!n) return out;
  if (assignor === "roundrobin") return out.map((_, p) => ids[p % n]);
  let p = 0;
  ids.forEach((id, i) => {
    const take = Math.floor(partitions / n) + (i < partitions % n ? 1 : 0);
    for (let k = 0; k < take; k++) out[p++] = id;
  });
  return out;
}

type Partition = { born: number[]; poison: Set<number>; position: number; committed: number; done: number; tries: number; retryAt: number };
type Consumer = { id: number; free: number; turn: number; diedAt: number | null };

const percentile = (sorted: number[], q: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0);
const sortedCopy = (a: number[]) => [...a].sort((x, y) => x - y);

// `pace`: traffic and speed that change during the run (Run for real), in place of the settings' own. A
// share of the messages may be held back because a box they need is down; they go to the log when it is
// back, with the time they first arrived, as a consumer that keeps retrying would have it.
export type Pace = { rate: number; processMs: number; held: number };
export function runQueue(settings: QueueSettings, events: QueueEvent[], seed: number, seconds: number, pace?: (t: number) => Pace): QueueResult {
  const P = settings.partitions;
  const keys = stream(seed, "keys");
  const hotDraw = stream(seed, "hot");
  const heldDraw = stream(seed, "held");
  let aside: number[] = []; // when each held message arrived
  const parts: Partition[] = Array.from({ length: P }, () => ({ born: [], poison: new Set(), position: 0, committed: 0, done: 0, tries: 0, retryAt: 0 }));
  for (let i = 0; i < settings.backlog; i++) parts[i % P].born.push(0);
  let nextId = 0;
  const join = (t: number): Consumer => ({ id: nextId++, free: t, turn: 0, diedAt: null });
  let group: Consumer[] = Array.from({ length: settings.consumers }, () => join(0));
  const members = () => group.map((c) => c.id);
  let owner = assign(P, members(), settings.assignor);
  let hot = settings.hot;
  let dlqOn = settings.dlq;
  let pauseUntil = 0;
  let paused = false; // inside a rebalance
  let produced = settings.backlog;
  let processed = 0;
  let duplicates = 0;
  let dlq = 0;
  let rebalances = 0;
  let pausedMs = 0;
  let due = 0; // fractional messages owed by the producers
  const delays: number[] = [];
  const recent: { at: number; delay: number }[] = [];
  const finished: number[] = [];
  const samples: QueueSample[] = [];
  const queue = [...events].sort((a, b) => a.at - b.at);
  let nextEvent = 0;

  // Survivors commit before they give a partition up; a dead consumer cannot, so whatever it had
  // done since its last commit is read again by the new owner.
  const rebalance = (t: number) => {
    const dead = new Set(group.filter((c) => c.diedAt !== null).map((c) => c.id));
    parts.forEach((p, i) => {
      if (dead.has(owner[i])) p.position = p.committed;
      else p.committed = p.position;
    });
    group = group.filter((c) => c.diedAt === null);
    owner = assign(P, members(), settings.assignor);
    pauseUntil = t + REBALANCE_MS;
    paused = true;
    rebalances++;
  };

  const end = Math.round(seconds * 1000);
  for (let now = 0; now <= end; now += TICK_MS) {
    while (nextEvent < queue.length && queue[nextEvent].at * 1000 <= now) {
      const e = queue[nextEvent++];
      if (e.kind === "kill") {
        const victim = group.find((c) => c.diedAt === null);
        if (victim) victim.diedAt = now;
      } else if (e.kind === "add") {
        if (group.length < QUEUE_LIMITS.consumers) {
          group.push(join(now));
          rebalance(now);
        }
      } else if (e.kind === "poison") {
        const p = parts[(e.partition ?? 0) % P];
        p.poison.add(p.born.length);
        p.born.push(now);
        produced++;
      } else if (e.kind === "hot") hot = e.on;
      else if (e.kind === "dlq") dlqOn = e.on;
    }
    if (group.some((c) => c.diedAt !== null && now - c.diedAt >= DETECT_MS)) rebalance(now);
    if (paused && now >= pauseUntil) paused = false;
    if (paused) pausedMs += TICK_MS;

    const { rate, processMs, held } = pace?.(now / 1000) ?? { ...settings, held: 0 };
    if (aside.length && !held) {
      for (const born of aside) parts[partitionOf(Math.floor(heldDraw() * (settings.keys ?? KEYS)), P)].born.push(born);
      aside = [];
    }
    due += (rate * TICK_MS) / 1000;
    for (; due >= 1; due--) {
      // Both streams advance for every message, so switching the hot key leaves the other keys alone.
      const spread = Math.floor(keys() * (settings.keys ?? KEYS));
      const isHot = hotDraw() < HOT_SHARE;
      produced++;
      if (held && heldDraw() < held) aside.push(now);
      else parts[partitionOf(hot && isHot ? HOT_KEY : spread, P)].born.push(now);
    }

    if (!paused && processMs < Infinity) {
      for (const c of group) {
        if (c.diedAt !== null) continue;
        const mine: number[] = [];
        for (let p = 0; p < P; p++) if (owner[p] === c.id) mine.push(p);
        c.free = Math.max(c.free, now);
        while (mine.length && c.free < now + TICK_MS) {
          let at = -1;
          for (let k = 0; k < mine.length; k++) {
            const p = parts[mine[(c.turn + k) % mine.length]];
            if (p.position < p.born.length && p.retryAt <= c.free) {
              at = (c.turn + k) % mine.length;
              break;
            }
          }
          if (at < 0) break;
          c.turn = at + 1;
          const p = parts[mine[at]];
          const offset = p.position;
          const failing = p.poison.has(offset);
          // A message already set aside is skipped when its offset is read again.
          if (failing && offset < p.done) {
            p.position++;
            continue;
          }
          c.free += processMs;
          if (failing) {
            p.tries++;
            if (dlqOn && p.tries >= MAX_TRIES) {
              dlq++;
              p.tries = 0;
              p.position++;
              p.done = Math.max(p.done, p.position);
            } else p.retryAt = c.free + RETRY_MS;
            continue;
          }
          p.position++;
          const delay = c.free - p.born[offset];
          if (offset < p.done) duplicates++;
          else {
            p.done = offset + 1;
            processed++;
            delays.push(delay);
          }
          recent.push({ at: c.free, delay });
          finished.push(c.free);
        }
      }
    }

    if (now % COMMIT_MS === 0) {
      for (let i = 0; i < P; i++) {
        const c = group.find((x) => x.id === owner[i]);
        if (c && c.diedAt === null) parts[i].committed = parts[i].position;
      }
    }

    if (now % SAMPLE_MS === 0) {
      while (finished.length && finished[0] <= now - 1000) finished.shift();
      let drop = 0;
      while (drop < recent.length && recent[drop].at <= now - 2000) drop++;
      recent.splice(0, drop);
      const window = recent.map((r) => r.delay).sort((a, b) => a - b);
      samples.push({
        t: now / 1000,
        ends: parts.map((p) => p.born.length),
        committed: parts.map((p) => p.committed),
        lag: parts.map((p) => p.born.length - p.committed),
        waiting: parts.reduce((t, p) => t + p.born.length - p.position, aside.length),
        owner: [...owner],
        stuck: parts.map((p) => p.poison.has(p.position) && p.position >= p.done),
        consumers: group.map((c) => ({ id: c.id, alive: c.diedAt === null })),
        rebalancing: paused,
        throughput: finished.length,
        p50: percentile(window, 0.5),
        p99: percentile(window, 0.99),
        duplicates,
        dlq,
        hot,
        dlqOn,
      });
    }
  }

  const last = samples[samples.length - 1];
  const all = sortedCopy(delays);
  const behind = (s: QueueSample) => s.lag.reduce((a, b) => a + b, 0) > settings.rate;
  let lastBehind = -1;
  samples.forEach((s, i) => {
    if (behind(s)) lastBehind = i;
  });
  return {
    settings,
    seconds,
    samples,
    produced,
    processed,
    duplicates,
    dlq,
    lag: last.lag,
    totalLag: last.lag.reduce((a, b) => a + b, 0),
    p50: percentile(all, 0.5),
    p99: percentile(all, 0.99),
    rebalances,
    pausedMs,
    idle: group.filter((c) => c.diedAt === null && !owner.includes(c.id)).length,
    drainedAt: lastBehind === samples.length - 1 ? null : lastBehind < 0 ? 0 : samples[lastBehind + 1].t,
  };
}

// --- Challenges -------------------------------------------------------------------------------------

export type QueueGuess = { question: string; options: { value: string; label: string }[]; right: string };

export type QueueScene = {
  id: string;
  title: string;
  brief: string;
  guess: QueueGuess;
  settings: QueueSettings;
  events: QueueEvent[];
  seed: number;
  // Words for a solved run, or null. Read from the seeded counts only.
  solved?: (r: QueueResult) => string | null;
};

export const RUN_SECONDS = 60;
const n = (v: number) => v.toLocaleString("en-GB");
const BASE: QueueSettings = { partitions: 6, consumers: 2, rate: 200, processMs: 8, assignor: "range", hot: false, dlq: false, backlog: 0 };

export const FREE_SCENE: QueueScene = {
  id: "free",
  title: "Free play",
  brief: "Set the traffic and the group, run it, then break it: kill a consumer, add one, skew the keys or send a message that always fails.",
  guess: {
    question: "200 messages a second, 2 consumers that handle 125 each: does the group keep up?",
    options: [{ value: "yes", label: "Keeps up" }, { value: "no", label: "Falls behind" }],
    right: "yes",
  },
  settings: BASE,
  events: [],
  seed: 1,
};

export const QUEUE_CHALLENGES: (QueueScene & { solved: NonNullable<QueueScene["solved"]> })[] = [
  {
    id: "queue-drain",
    title: "Drain the backlog",
    brief: "3,000 messages are waiting and 240 more arrive every second. Choose how many consumers clear the backlog, with none left idle.",
    guess: {
      question: "Six partitions. What is the fewest consumers that clears the backlog in a minute?",
      options: [{ value: "3", label: "3" }, { value: "4", label: "4" }, { value: "6", label: "6" }, { value: "12", label: "12" }],
      right: "6",
    },
    settings: { ...BASE, rate: 240, processMs: 12, backlog: 3000 },
    events: [],
    seed: 2,
    solved: (r) =>
      r.drainedAt !== null && r.idle === 0
        ? `Drained after ${n(r.drainedAt)} s with no consumer idle. A partition is read by one consumer at a time, so consumers beyond ${r.settings.partitions} would have had nothing to do.`
        : null,
  },
  {
    id: "queue-hotkey",
    title: "One hot key",
    brief: "Seven messages in ten carry the same key, so they land on the same partition. Get the group to keep up.",
    guess: {
      question: "One partition is falling behind. Will adding consumers fix it?",
      options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }],
      right: "no",
    },
    settings: { ...BASE, partitions: 4, hot: true },
    events: [],
    seed: 3,
    solved: (r) => {
      const last = r.samples[r.samples.length - 1];
      return !last.hot && r.totalLag <= r.settings.rate
        ? "Keeping up. Splitting the key spread its messages over the partitions; extra consumers could not, because one partition has one reader. The price: messages for that key are no longer in order."
        : null;
    },
  },
  {
    id: "queue-poison",
    title: "A poison message",
    brief: "At second 5 a message arrives that fails every time. Keep its partition moving.",
    guess: {
      question: "What happens behind a message that always fails?",
      options: [{ value: "skip", label: "It is skipped" }, { value: "partition", label: "Its partition waits" }, { value: "group", label: "The whole group stops" }],
      right: "partition",
    },
    settings: { ...BASE, partitions: 3, consumers: 3, rate: 90, processMs: 10 },
    events: [{ at: 5, kind: "poison", partition: 1 }],
    seed: 4,
    solved: (r) =>
      r.dlq > 0 && r.totalLag <= r.settings.rate
        ? `Moving again. After ${MAX_TRIES} tries the message went to the dead-letter queue, where someone has to look at it; the ${r.settings.partitions - 1} other partitions never stopped.`
        : null,
  },
];
