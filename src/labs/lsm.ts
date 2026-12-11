// LSM lab core (GH-88): a small, real log-structured engine over a seeded workload. Writes go to a
// write-ahead log and a sorted memtable; a full memtable is flushed to an immutable SSTable with a
// bloom filter and a sparse index; compaction merges SSTables, size-tiered or levelled, and drops
// tombstones at the bottom. Compaction runs on a byte budget, so it can fall behind: the debt and the
// SSTables a read must check then grow. Everything is counted, nothing is timed, so a seed gives the
// same counters on every machine. The real algorithm, not RocksDB: no block cache, no partitioned
// levels, one thread.
//
// A B-tree is counted beside it for comparison: each update writes the log record and one whole page
// (DDIA 1e p. 121: "at least twice"), a split writes three pages (p. 118), and a read walks the tree's
// levels with the root cached (p. 118). Our numbers, labelled as ours where shown.
import { mulberry32 } from "@/src/sim/rng";

export type Compaction = "tiered" | "levelled";
export type LsmConfig = {
  engine: "lsm" | "btree";
  compaction: Compaction;
  memtableKeys: number; // entries the memtable holds before it is flushed
  bitsPerKey: number; // bloom filter size; 0 = no filter
  fanout: number; // tiered: runs per tier before they merge; levelled: size ratio between levels
  compactionRate: number; // bytes compaction may write per byte the application writes; Infinity keeps up
  recordBytes: number; // key and value together
  pageBytes: number; // SSTable block and B-tree page
};
export type LsmWorkload = {
  ops: number;
  writeShare: number; // of all operations
  deleteShare: number; // of writes
  absentShare: number; // of reads: keys that were never written
  keyspace: number;
  skew: number; // Zipf s over the keyspace; 0 is uniform
  seed: number;
};

export const DEFAULT_CONFIG: LsmConfig = { engine: "lsm", compaction: "tiered", memtableKeys: 1_000, bitsPerKey: 10, fanout: 4, compactionRate: Infinity, recordBytes: 100, pageBytes: 4_096 };
export const LSM_LIMITS = { ops: 400_000, keyspace: 1_000_000, memtableKeys: 100_000, bitsPerKey: 32, fanout: 16 } as const;

// One immutable sorted run. `level` is its tier (tiered) or level (levelled); L0 is fresh flushes.
export type Run = { id: number; level: number; keys: Int32Array; tomb: Uint8Array; bloom: Bloom | null; bytes: number };

// --- Bloom filter: m bits, k hashes by double hashing (Kirsch and Mitzenmacher). ---------------------
export type Bloom = { bits: Uint32Array; m: number; k: number };
const h1 = (x: number) => {
  let h = Math.imul(x ^ 0x9e3779b9, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
};
const h2 = (x: number) => {
  let h = Math.imul(x ^ 0x7f4a7c15, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x165667b1);
  return ((h ^ (h >>> 13)) | 1) >>> 0;
};
// The k that gives the fewest false positives for m/n bits per key: (m/n) ln 2.
export const bestK = (bitsPerKey: number) => Math.max(1, Math.round(bitsPerKey * Math.LN2));
// The textbook rate for n keys in m bits with k hashes: (1 - e^(-kn/m))^k.
export const theoreticalFp = (bitsPerKey: number, k = bestK(bitsPerKey)) => (1 - Math.exp(-k / bitsPerKey)) ** k;

export function makeBloom(keys: ArrayLike<number>, bitsPerKey: number): Bloom | null {
  if (bitsPerKey <= 0 || keys.length === 0) return null;
  const m = Math.max(64, Math.ceil(keys.length * bitsPerKey));
  const k = bestK(bitsPerKey);
  const bits = new Uint32Array(Math.ceil(m / 32));
  for (let i = 0; i < keys.length; i++) {
    const a = h1(keys[i]);
    const b = h2(keys[i]);
    for (let j = 0; j < k; j++) {
      const bit = (a + Math.imul(j, b)) >>> 0;
      const p = bit % m;
      bits[p >>> 5] |= 1 << (p & 31);
    }
  }
  return { bits, m, k };
}
export function mayContain(f: Bloom, key: number): boolean {
  const a = h1(key);
  const b = h2(key);
  for (let j = 0; j < f.k; j++) {
    const p = ((a + Math.imul(j, b)) >>> 0) % f.m;
    if (!(f.bits[p >>> 5] & (1 << (p & 31)))) return false;
  }
  return true;
}

// --- Keys -------------------------------------------------------------------------------------------
// Zipf ranks scrambled over the keyspace by a multiplier coprime with it, so popular keys are spread
// across SSTables rather than all at one end.
function keyStream(keyspace: number, skew: number, rng: () => number) {
  const cdf = new Float64Array(keyspace);
  let total = 0;
  for (let i = 0; i < keyspace; i++) cdf[i] = total += 1 / (i + 1) ** skew;
  let mult = 2_654_435_761 % keyspace || 1;
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  while (gcd(mult, keyspace) !== 1) mult++;
  return () => {
    const u = rng() * total;
    let lo = 0;
    let hi = keyspace - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid] > u) hi = mid;
      else lo = mid + 1;
    }
    // Written keys are even and never-written keys odd, so an absent key falls inside SSTables' key
    // ranges, as a username that is free does, and fence pointers alone cannot rule it out.
    return 2 * Number((BigInt(lo) * BigInt(mult)) % BigInt(keyspace));
  };
}

// --- Counters ---------------------------------------------------------------------------------------
export type LsmCounters = {
  userBytes: number; // what the application wrote
  walBytes: number;
  flushBytes: number;
  compactBytes: number; // written by compaction
  pageBytes: number; // B-tree page writes
  writeAmp: number; // bytes written to disk / bytes the application wrote
  gets: number;
  absentGets: number;
  blockReads: number; // SSTable blocks (or B-tree pages) read from disk
  absentBlockReads: number;
  readAmp: number; // disk reads per get
  absentReadAmp: number; // disk reads per get of a key that was never written
  bloomChecks: number;
  falsePositives: number;
  fpRate: number; // false positives / bloom checks on runs without the key
  bloomBytes: number; // memory the filters take now
  runs: number; // SSTables now
  maxRuns: number;
  debtBytes: number; // compaction due but not yet done, now
  maxDebtBytes: number;
  diskBytes: number;
  liveBytes: number;
  spaceAmp: number;
  splits: number; // B-tree page splits
  btreeLevels: number;
};
export type LsmFrame = { op: number; runs: { id: number; level: number; bytes: number }[]; debtBytes: number; readAmp: number; writeAmp: number };
// What happened to the SSTables, in order, so the lab can replay each flush and merge. Capped: a run
// with more events than the cap is drawn from its frames instead.
export type RunShape = { id: number; level: number; bytes: number };
export type LsmEvent = { op: number; kind: "flush"; out: RunShape } | { op: number; kind: "merge"; inputs: number[]; out: RunShape | null };
export const MAX_EVENTS = 3_000;
// One get on the final SSTables, newest first: what each SSTable cost it. "range": the key is outside
// the SSTable's first and last key (fence pointers, in memory); "filter": its bloom filter said no;
// "false": the filter said maybe and a block read found nothing; "read": no filter, a block read found
// nothing; "found": a block read found the key.
export type ProbeStep = { id: number; result: "range" | "filter" | "false" | "read" | "found" };
export type Lookup = { key: number; present: boolean; inMemtable: boolean; steps: ProbeStep[]; reads: number };
export type LsmResult = { counters: LsmCounters; frames: LsmFrame[]; events: LsmEvent[] | null; lookups: Lookup[] };

type Task = { inputs: Run[]; to: number; bytes: number };

export function runLsm(config: LsmConfig, w: LsmWorkload, points = 0): LsmResult {
  check(config, w);
  return config.engine === "btree" ? runBtree(config, w, points) : runTree(config, w, points);
}

function check(c: LsmConfig, w: LsmWorkload) {
  const int = (name: string, v: number, lo: number, hi: number) => {
    if (!Number.isInteger(v) || v < lo || v > hi) throw new RangeError(`${name} must be a whole number from ${lo} to ${hi}`);
  };
  int("ops", w.ops, 1, LSM_LIMITS.ops);
  int("keyspace", w.keyspace, 1, LSM_LIMITS.keyspace);
  int("memtableKeys", c.memtableKeys, 1, LSM_LIMITS.memtableKeys);
  int("fanout", c.fanout, 2, LSM_LIMITS.fanout);
  if (!(c.bitsPerKey >= 0 && c.bitsPerKey <= LSM_LIMITS.bitsPerKey)) throw new RangeError("bitsPerKey must be from 0 to 32");
  if (!(c.compactionRate > 0)) throw new RangeError("compactionRate must be above 0");
  for (const [n, v] of [["writeShare", w.writeShare], ["deleteShare", w.deleteShare], ["absentShare", w.absentShare]] as const) if (!(v >= 0 && v <= 1)) throw new RangeError(`${n} must be from 0 to 1`);
}

function runTree(c: LsmConfig, w: LsmWorkload, points: number): LsmResult {
  const rng = mulberry32(w.seed);
  const nextKey = keyStream(w.keyspace, w.skew, rng);
  const R = c.recordBytes;
  const mem = new Map<number, number>(); // key -> 1 if tombstone
  let runs: Run[] = []; // newest first within a level
  let nextId = 1;
  const k = { userBytes: 0, walBytes: 0, flushBytes: 0, compactBytes: 0, gets: 0, absentGets: 0, blockReads: 0, absentBlockReads: 0, bloomChecks: 0, falsePositives: 0, negatives: 0, maxRuns: 0, maxDebt: 0 };
  let budget = 0;
  let progress = 0; // bytes of the current task already done
  const frames: LsmFrame[] = [];
  const every = points ? Math.max(1, Math.floor(w.ops / points)) : 0;
  let winGets = 0;
  let winReads = 0;

  let events: LsmEvent[] | null = [];
  let opNow = 0;
  const log = (e: LsmEvent) => {
    if (!events) return;
    if (events.length >= MAX_EVENTS) events = null;
    else events.push(e);
  };
  const levelRuns = (l: number) => runs.filter((r) => r.level === l);
  const levelBytes = (l: number) => levelRuns(l).reduce((n, r) => n + r.bytes, 0);
  const deepest = () => runs.reduce((d, r) => Math.max(d, r.level), 0);
  const runBytes = c.memtableKeys * R;

  // Every merge that is due on the current shape; the first is done first.
  function due(): Task[] {
    const out: Task[] = [];
    const top = deepest();
    for (let l = 0; l <= top; l++) {
      const here = levelRuns(l);
      if (c.compaction === "tiered") {
        if (here.length >= c.fanout) out.push({ inputs: here, to: l + 1, bytes: here.reduce((n, r) => n + r.bytes, 0) });
      } else if (l === 0) {
        if (here.length >= c.fanout) {
          const inputs = [...here, ...levelRuns(1)];
          out.push({ inputs, to: 1, bytes: inputs.reduce((n, r) => n + r.bytes, 0) });
        }
      } else if (levelBytes(l) > runBytes * c.fanout ** (l + 1)) {
        const inputs = [...here, ...levelRuns(l + 1)];
        out.push({ inputs, to: l + 1, bytes: inputs.reduce((n, r) => n + r.bytes, 0) });
      }
    }
    return out;
  }

  // Merge newest over oldest; tombstones survive unless nothing older can lie beneath the output.
  function merge(t: Task) {
    const ids = new Set(t.inputs.map((r) => r.id));
    const older = [...t.inputs].sort((a, b) => b.level - a.level || a.id - b.id); // oldest first
    const seen = new Map<number, number>();
    for (const r of older) for (let i = 0; i < r.keys.length; i++) seen.set(r.keys[i], r.tomb[i]);
    const bottom = !runs.some((r) => !ids.has(r.id) && r.level >= t.to);
    const keys = [...seen.keys()].filter((key) => !(bottom && seen.get(key))).sort((a, b) => a - b);
    const out = Int32Array.from(keys);
    const tomb = Uint8Array.from(keys, (key) => seen.get(key)!);
    const bytes = out.length * R;
    k.compactBytes += bytes;
    runs = runs.filter((r) => !ids.has(r.id));
    const made = out.length ? { id: nextId++, level: t.to, keys: out, tomb, bloom: makeBloom(out, c.bitsPerKey), bytes } : null;
    if (made) runs.push(made);
    log({ op: opNow, kind: "merge", inputs: t.inputs.map((r) => r.id), out: made && { id: made.id, level: made.level, bytes } });
  }

  // Spend the budget on due merges in order; a merge takes effect only once all its bytes are paid.
  // Unspent budget is not banked when nothing is due, so idle time cannot pre-pay later debt.
  function compact(): boolean {
    let merged = false;
    for (;;) {
      const [t] = due();
      if (!t) {
        progress = 0;
        budget = 0;
        return merged;
      }
      if (budget + progress < t.bytes) {
        progress += budget;
        budget = 0;
        return merged;
      }
      budget -= t.bytes - progress;
      progress = 0;
      merge(t);
      merged = true;
    }
  }

  function flush() {
    const keys = Int32Array.from([...mem.keys()].sort((a, b) => a - b));
    const tomb = Uint8Array.from(keys, (key) => mem.get(key)!);
    mem.clear();
    const bytes = keys.length * R;
    k.flushBytes += bytes;
    const id = nextId++;
    runs.push({ id, level: 0, keys, tomb, bloom: makeBloom(keys, c.bitsPerKey), bytes });
    log({ op: opNow, kind: "flush", out: { id, level: 0, bytes } });
  }

  // Newest data first: the memtable, then L0 newest first, then each deeper level.
  const order = () => [...runs].sort((a, b) => a.level - b.level || b.id - a.id);
  const find = (r: Run, key: number) => {
    let lo = 0;
    let hi = r.keys.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (r.keys[mid] === key) return mid;
      if (r.keys[mid] < key) lo = mid + 1;
      else hi = mid - 1;
    }
    return -1;
  };

  let ordered = order();
  let dirty = false;
  for (let op = 0; op < w.ops; op++) {
    opNow = op + 1;
    if (rng() < w.writeShare) {
      const key = nextKey();
      const del = rng() < w.deleteShare ? 1 : 0;
      k.userBytes += R;
      k.walBytes += R;
      mem.set(key, del);
      if (mem.size >= c.memtableKeys) {
        flush();
        dirty = true;
      }
      budget += R * c.compactionRate;
      if (compact()) dirty = true;
    } else {
      const absent = rng() < w.absentShare;
      const key = absent ? 2 * Math.floor(rng() * w.keyspace) + 1 : nextKey();
      k.gets++;
      if (absent) k.absentGets++;
      winGets++;
      if (!mem.has(key)) {
        if (dirty) {
          ordered = order();
          dirty = false;
        }
        let reads = 0;
        for (const r of ordered) {
          if (key < r.keys[0] || key > r.keys[r.keys.length - 1]) continue; // fence pointers, in memory
          if (r.bloom) {
            k.bloomChecks++;
            const maybe = mayContain(r.bloom, key);
            const at = find(r, key);
            if (at < 0) k.negatives++;
            if (!maybe) continue;
            reads++; // the sparse index names one block; it is read
            if (at < 0) {
              k.falsePositives++;
              continue;
            }
            break;
          }
          reads++;
          if (find(r, key) >= 0) break;
        }
        k.blockReads += reads;
        winReads += reads;
        if (absent) k.absentBlockReads += reads;
      }
    }
    k.maxRuns = Math.max(k.maxRuns, runs.length);
    if (op % 64 === 0 || op === w.ops - 1) k.maxDebt = Math.max(k.maxDebt, debt());
    if (every && ((op + 1) % every === 0 || op === w.ops - 1) && frames.length < points) {
      frames.push({ op: op + 1, runs: order().map((r) => ({ id: r.id, level: r.level, bytes: r.bytes })), debtBytes: debt(), readAmp: winGets ? winReads / winGets : 0, writeAmp: written() / Math.max(1, k.userBytes) });
      winGets = winReads = 0;
    }
  }

  function debt() {
    return Math.max(0, due().reduce((n, t) => n + t.bytes, 0) - progress);
  }
  function written() {
    return k.walBytes + k.flushBytes + k.compactBytes;
  }
  // Two sample gets on the final shape, for the lab to replay: a key that was written and is still
  // live (taken from the oldest data, so the walk is long), and one that was never written (odd keys
  // never are), from the middle of the biggest SSTable so fence pointers cannot rule it out.
  function walk(key: number): Lookup {
    const steps: ProbeStep[] = [];
    let reads = 0;
    let present = false;
    const inMemtable = mem.has(key);
    if (!inMemtable)
      for (const r of order()) {
        if (key < r.keys[0] || key > r.keys[r.keys.length - 1]) {
          steps.push({ id: r.id, result: "range" });
          continue;
        }
        if (r.bloom && !mayContain(r.bloom, key)) {
          steps.push({ id: r.id, result: "filter" });
          continue;
        }
        reads++;
        const at = find(r, key);
        if (at >= 0) {
          steps.push({ id: r.id, result: "found" });
          present = !r.tomb[at];
          break;
        }
        steps.push({ id: r.id, result: r.bloom ? "false" : "read" });
      }
    return { key, present: inMemtable ? !mem.get(key) : present, inMemtable, steps, reads };
  }
  const lookups: Lookup[] = [];
  const biggest = [...runs].sort((a, b) => b.bytes - a.bytes || a.id - b.id)[0];
  if (biggest) {
    const mid = biggest.keys[biggest.keys.length >> 1];
    let present: Lookup | null = null;
    for (let i = 0; i < 400 && !present; i++) {
      const key = biggest.keys[(biggest.keys.length >> 1) + i];
      if (key === undefined) break;
      const l = walk(key);
      if (l.present && !l.inMemtable) present = l;
    }
    if (present) lookups.push(present);
    lookups.push(walk(mid + 1));
  }

  const live = new Map<number, number>();
  for (const r of [...runs].sort((a, b) => b.level - a.level || a.id - b.id)) for (let i = 0; i < r.keys.length; i++) live.set(r.keys[i], r.tomb[i]);
  for (const [key, t] of mem) live.set(key, t);
  let liveKeys = 0;
  for (const t of live.values()) if (!t) liveKeys++;
  const diskBytes = runs.reduce((n, r) => n + r.bytes, 0);
  const bloomBytes = runs.reduce((n, r) => n + (r.bloom ? r.bloom.bits.byteLength : 0), 0);
  return {
    counters: {
      userBytes: k.userBytes,
      walBytes: k.walBytes,
      flushBytes: k.flushBytes,
      compactBytes: k.compactBytes,
      pageBytes: 0,
      writeAmp: k.userBytes ? written() / k.userBytes : 0,
      gets: k.gets,
      absentGets: k.absentGets,
      blockReads: k.blockReads,
      absentBlockReads: k.absentBlockReads,
      readAmp: k.gets ? k.blockReads / k.gets : 0,
      absentReadAmp: k.absentGets ? k.absentBlockReads / k.absentGets : 0,
      bloomChecks: k.bloomChecks,
      falsePositives: k.falsePositives,
      fpRate: k.negatives ? k.falsePositives / k.negatives : 0,
      bloomBytes,
      runs: runs.length,
      maxRuns: k.maxRuns,
      debtBytes: debt(),
      maxDebtBytes: k.maxDebt,
      diskBytes,
      liveBytes: liveKeys * R,
      spaceAmp: liveKeys ? diskBytes / (liveKeys * R) : 0,
      splits: 0,
      btreeLevels: 0,
    },
    frames,
    events,
    lookups,
  };
}

// The B-tree, counted: every update writes its log record and its whole leaf page; a new key that
// fills a leaf splits it, writing two halves and the parent. Reads walk the levels below a cached root.
function runBtree(c: LsmConfig, w: LsmWorkload, points: number): LsmResult {
  const rng = mulberry32(w.seed);
  const nextKey = keyStream(w.keyspace, w.skew, rng);
  const R = c.recordBytes;
  const perLeaf = Math.max(2, Math.floor(c.pageBytes / R));
  const branching = Math.max(2, Math.floor(c.pageBytes / 16)); // a key and a page reference per entry (ours)
  const present = new Uint8Array(w.keyspace);
  let keys = 0;
  let leafFill = 0; // keys in the leaf now filling, so splits come at a steady rate
  let leaves = 1;
  const k = { userBytes: 0, walBytes: 0, pageBytes: 0, gets: 0, absentGets: 0, reads: 0, absentReads: 0, splits: 0 };
  const levels = () => Math.max(1, Math.ceil(Math.log(Math.max(2, leaves)) / Math.log(branching)));
  const frames: LsmFrame[] = [];
  const every = points ? Math.max(1, Math.floor(w.ops / points)) : 0;
  for (let op = 0; op < w.ops; op++) {
    if (rng() < w.writeShare) {
      const key = nextKey() / 2;
      const del = rng() < w.deleteShare;
      k.userBytes += R;
      k.walBytes += R;
      k.pageBytes += c.pageBytes;
      if (!del && !present[key]) {
        present[key] = 1;
        keys++;
        if (++leafFill >= perLeaf) {
          // a full leaf splits into two half-full pages and the parent gains a boundary
          k.splits++;
          k.pageBytes += 3 * c.pageBytes;
          leaves++;
          leafFill = Math.floor(perLeaf / 2);
        }
      } else if (del && present[key]) {
        present[key] = 0;
        keys--;
      }
    } else {
      const absent = rng() < w.absentShare;
      if (!absent) nextKey();
      else rng();
      k.gets++;
      if (absent) k.absentGets++;
      const reads = levels(); // the root is cached; each level below it is one page read
      k.reads += reads;
      if (absent) k.absentReads += reads;
    }
    if (every && ((op + 1) % every === 0 || op === w.ops - 1) && frames.length < points) frames.push({ op: op + 1, runs: [], debtBytes: 0, readAmp: levels(), writeAmp: (k.walBytes + k.pageBytes) / Math.max(1, k.userBytes) });
  }
  const disk = leaves * c.pageBytes;
  return {
    counters: {
      userBytes: k.userBytes,
      walBytes: k.walBytes,
      flushBytes: 0,
      compactBytes: 0,
      pageBytes: k.pageBytes,
      writeAmp: k.userBytes ? (k.walBytes + k.pageBytes) / k.userBytes : 0,
      gets: k.gets,
      absentGets: k.absentGets,
      blockReads: k.reads,
      absentBlockReads: k.absentReads,
      readAmp: k.gets ? k.reads / k.gets : 0,
      absentReadAmp: k.absentGets ? k.absentReads / k.absentGets : 0,
      bloomChecks: 0,
      falsePositives: 0,
      fpRate: 0,
      bloomBytes: 0,
      runs: 0,
      maxRuns: 0,
      debtBytes: 0,
      maxDebtBytes: 0,
      diskBytes: disk,
      liveBytes: keys * R,
      spaceAmp: keys ? disk / (keys * R) : 0,
      splits: k.splits,
      btreeLevels: levels(),
    },
    frames,
    events: [],
    lookups: [],
  };
}
