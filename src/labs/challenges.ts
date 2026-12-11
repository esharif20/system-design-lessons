// Guided challenges for the /labs page. Each is checked on seeded counts or on the plan Postgres
// chose, never on a time, so a pass on one machine is a pass on every machine.
import type { LsmSettings } from "@/src/contracts";
import type { LsmCounters, LsmWorkload } from "./lsm";
import type { CacheInput, CacheResult } from "./cache";
import type { CacheTraffic } from "./measured";
import type { Explained, PlanStep } from "./pg";

export type CacheOutcome = { input: CacheInput; result: CacheResult; others: { input: CacheInput; result: CacheResult }[] };
export type CacheChallenge = { id: string; title: string; brief: string; traffic: CacheTraffic; target?: number; initial?: Partial<Pick<CacheInput, "policy" | "capacity">>; passed: (o: CacheOutcome) => boolean; done: (o: CacheOutcome) => string };

export type PgSpec = { table: string; rows: number; query: string; indexes: string[] };
export type PgChallenge = { id: string; title: string; brief: string; lab: PgSpec; passed: (e: Explained) => boolean; done: (e: Explained) => string };

const pct = (r: number) => `${Math.round(r * 100)}%`;
const nf = new Intl.NumberFormat("en-GB");
const share = (a: number, b: number) => `${+((a / b) * 100).toPrecision(2)}%`;
const rateOf = (o: CacheOutcome, policy: CacheInput["policy"]) => (o.input.policy === policy ? o.result : o.others.find((x) => x.input.policy === policy)?.result)?.hitRate;

export const CACHE_CHALLENGES: CacheChallenge[] = [
  {
    id: "size-for-80",
    title: "Size it for 80%",
    brief: "The model assumes 80% of reads hit. With LRU, find a size that really gets 80% on this traffic.",
    traffic: { keyspace: 100_000, skew: 1 },
    target: 0.8, // drawn on the chart; `passed` is the check
    passed: (o) => o.input.policy === "lru" && o.result.hitRate >= 0.8,
    done: (o) => `${nf.format(o.input.capacity)} keys, ${share(o.input.capacity, o.input.keyspace)} of the keyspace, gets ${pct(o.result.hitRate)}. A cache much smaller than the data catches most reads when a few keys are popular.`,
  },
  {
    id: "when-lfu-loses",
    title: "When LFU loses",
    brief: "LFU keeps the keys read most often, and on steady traffic it wins. Here the popular keys change every 50,000 reads. Pick the policy that hits most now.",
    traffic: { keyspace: 100_000, skew: 1, shiftEvery: 50_000 },
    initial: { policy: "lfu" },
    passed: (o) => o.others.every((x) => x.result.hitRate < o.result.hitRate),
    done: (o) => `${o.input.policy.toUpperCase()} ${pct(o.result.hitRate)} against LFU ${pct(rateOf(o, "lfu")!)}. LFU's counts never fade, so it holds on to keys that were popular and evicts the new favourites first.`,
  },
  {
    id: "no-favourites",
    title: "Traffic with no favourites",
    brief: "Every key is equally likely now. Get the hit rate to 50%.",
    traffic: { keyspace: 100_000, skew: 0 },
    target: 0.5,
    passed: (o) => o.result.hitRate >= 0.5,
    done: (o) => `It took ${nf.format(o.input.capacity)} keys, about half of them. With no popular keys, the hit rate is roughly the share of keys the cache holds, whatever the policy.`,
  },
];

const deepest = (s: PlanStep): PlanStep[] => [s, ...s.children.flatMap(deepest)];

export const PG_CHALLENGES: PgChallenge[] = [
  {
    id: "stop-reading-everything",
    title: "Stop reading the whole table",
    brief: "One customer has 20 orders among 200,000. Without an index Postgres reads every row to find them. Make it read only those.",
    lab: {
      table: "orders",
      rows: 200_000,
      query: "SELECT id, total_pence FROM orders WHERE customer_id = 42",
      indexes: ["CREATE INDEX orders_total ON orders (total_pence)", "CREATE INDEX orders_customer ON orders (customer_id)"],
    },
    passed: (e) => e.rowsRead <= 20 && !e.nodes.includes("Seq Scan"),
    done: (e) => `${nf.format(e.rowsRead)} rows read and ${nf.format(e.pages)} pages, where the full scan read 200,000 rows. The index is sorted by customer, so Postgres goes straight to customer 42.`,
  },
  {
    id: "index-only",
    title: "Answer from the index alone",
    brief: "The hot query wants a customer's orders with date and total, newest first. Pick an index Postgres can answer it from without visiting the table.",
    lab: {
      table: "orders",
      rows: 200_000,
      query: "SELECT created_at, total_pence FROM orders WHERE customer_id = 42 ORDER BY created_at DESC",
      indexes: [
        "CREATE INDEX orders_customer ON orders (customer_id)",
        "CREATE INDEX orders_customer_date ON orders (customer_id, created_at)",
        "CREATE INDEX orders_covering ON orders (customer_id, created_at) INCLUDE (total_pence)",
      ],
    },
    passed: (e) => deepest(e.plan).some((s) => s.node === "Index Only Scan" && s.heapFetches === 0),
    done: () => "Index Only Scan with no table visits: the covering index holds every column the query asks for, already in date order. The cost is a bigger index to write on every insert.",
  },
  {
    id: "ranges-need-order",
    title: "Ranges need order",
    brief: "List keys kitty01000 to kitty01999. A hash index finds one key fast. Does it help with a range?",
    lab: {
      table: "kitties",
      rows: 100_000,
      query: "SELECT key, plays FROM kitties WHERE key BETWEEN 'kitty01000' AND 'kitty01999'",
      indexes: ["CREATE INDEX kitties_hash ON kitties USING hash (key)", "CREATE INDEX kitties_btree ON kitties (key)"],
    },
    passed: (e) => e.rowsRead <= 1_000 && e.indexesUsed.length > 0,
    done: () => "The B-tree keeps keys in order, so the range is one walk down the tree and along the leaves. A hash index scatters neighbouring keys, so Postgres falls back to reading every row.",
  },
];

// LSM lab challenges (GH-88), checked on the engine's seeded counters. Each starts from a design that
// does not pass, so nothing is solved before the learner changes something.

export type LsmControlName = "engine" | "compaction" | "memtableKeys" | "bitsPerKey" | "compactionRate" | "pageBytes";
export type LsmChallenge = { id: string; title: string; brief: string; workload: LsmWorkload; start: LsmSettings; controls: LsmControlName[]; passed: (k: LsmCounters) => boolean; done: (k: LsmCounters) => string };

const kb = (b: number) => `${Math.round(b / 1024)} KB`;
export const LSM_FREE: Pick<LsmChallenge, "workload" | "start" | "controls"> = {
  workload: { ops: 100_000, writeShare: 0.6, deleteShare: 0.05, absentShare: 0.3, keyspace: 100_000, skew: 0.8, seed: 1 },
  start: { engine: "lsm", compaction: "tiered", memtableKeys: 1000, bitsPerKey: 10, compactionRate: null },
  controls: ["engine", "compaction", "memtableKeys", "bitsPerKey", "compactionRate"],
};

export const LSM_CHALLENGES: LsmChallenge[] = [
  {
    id: "free-names",
    title: "Free names, cheaply",
    brief: "Nine reads in ten ask for a key that was never written. Get the average below 0.15 disk reads for those, with the filters in under 32 KB.",
    workload: { ops: 100_000, writeShare: 0.2, deleteShare: 0, absentShare: 0.9, keyspace: 50_000, skew: 0, seed: 1 },
    start: { engine: "lsm", compaction: "tiered", fanout: 10, memtableKeys: 500, bitsPerKey: 0, compactionRate: null },
    controls: ["bitsPerKey", "memtableKeys"],
    passed: (k) => k.absentReadAmp <= 0.15 && k.bloomBytes <= 32_768,
    done: (k) => `${k.absentReadAmp.toFixed(2)} disk reads per missing key with ${kb(k.bloomBytes)} of filters. A filter answers "definitely not here" for most SSTables, so they are never read.`,
  },
  {
    id: "write-heavy",
    title: "Write-heavy: pick the compaction",
    brief: "Almost every operation is a write of a new key. Find the setting that writes at most 5 bytes to disk for every byte the application writes.",
    workload: { ops: 100_000, writeShare: 0.95, deleteShare: 0, absentShare: 0, keyspace: 1_000_000, skew: 0, seed: 1 },
    start: { engine: "btree", compaction: "levelled", memtableKeys: 2000, bitsPerKey: 10, compactionRate: null },
    controls: ["engine", "compaction"],
    passed: (k) => k.writeAmp <= 5,
    done: (k) => `${k.writeAmp.toFixed(1)} bytes written per byte: size-tiered compaction rewrites data fewer times than levelled, and far fewer than a B-tree rewriting a whole page per update.`,
  },
  {
    id: "keep-up",
    title: "Keep compaction caught up",
    brief: "Compaction gets 3 bytes of disk bandwidth for each byte written, and it is falling behind. End the run with at most 1 MB still waiting and at most 10 SSTables.",
    workload: { ops: 150_000, writeShare: 0.8, deleteShare: 0, absentShare: 0.2, keyspace: 200_000, skew: 0.5, seed: 1 },
    start: { engine: "lsm", compaction: "levelled", memtableKeys: 1000, bitsPerKey: 10, compactionRate: 3 },
    controls: ["compaction", "compactionRate", "memtableKeys"],
    passed: (k) => k.debtBytes <= 1_048_576 && k.runs <= 10,
    done: (k) => `${kb(k.debtBytes)} waiting and ${k.runs} SSTables at the end. Compaction shares the disk with incoming writes; give it too little and the backlog only grows.`,
  },
];
