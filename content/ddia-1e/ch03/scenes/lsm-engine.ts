// Scene "lsm-engine" (S4; DDIA 1e, ch. 3, the SSTable construction, LSM-tree and performance
// sections; lesson.md 3.4-3.6). Writes land in a sorted in-memory
// tree and an unsorted log; full memtables flush as SSTables; reads walk newest to oldest, and Bloom
// filters spare the disk for keys that are not there.
import type { Entity, Link, Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH3_NOTE, CH3_RPS, SEC, onScreen, step } from "./step";

// Our example keys, arriving in no particular order; the memtable holds them sorted.
const ARRIVALS = ["kiwi", "apple", "plum", "fig", "lime"];
const SST = 3; // SSTables in our example cascade

export const lsmMetrics = (): Metrics => ({
  rps: CH3_RPS,
  "present.disk": 1, // a key in the newest SSTable: memtable miss, then one SSTable read
  "absent.disk": SST, // a key nowhere: possibly one disk read per SSTable, back to the oldest
  "bloom.disk": 0, // "zebra": every filter has a 0 where it hashes, so no SSTable is read (example)
  "bloom.phantom": 1, // "phantom": filter 1 has all its bits set by other keys, a false maybe, so one SSTable is read for nothing (example)
  "bloom.present": 1, // "handiwork": filter 3 says maybe and SSTable 3 holds it, so one read finds it (example)
  sstables: SST,
});

const sst = (id: string, Y: number, label: string, line: string): Entity => ({
  id, kind: "cells", variant: "log", cells: 5, at: onScreen(130, Y, 5.2, 1.2), label, priority: 5,
  explain: { line, why: ["It is sorted by key and never modified once written."], ref: SEC.LSM },
});
const bloom = (id: string, Y: number, label: string): Entity => ({
  id, kind: "cells", variant: "bits", cells: 4, tone: "memory", at: onScreen(-110, Y, 4.2, 1.2), label, priority: 3,
  explain: { line: "A compact in-memory guess at which keys exist", why: ["It can say for sure that a key is not in its SSTable.", "Then the read skips that file without touching the disk."], ref: SEC.PERF },
});

const entities: Entity[] = [
  { id: "writes", kind: "client", at: onScreen(-310, -170, 1.6, 1.2), label: "Writes", scale: 1.3, priority: 4,
    explain: { line: "Writes arriving in any key order", why: ["The engine must still produce files sorted by key."], ours: true } },
  { id: "mem", kind: "vertex", variant: "tree", tone: "memory", at: onScreen(-90, -170, 1.6, 1.6), label: "memtable", priority: 5,
    explain: { line: "A balanced tree in memory, kept sorted", why: ["Red-black or AVL trees accept keys in any order and read back sorted.", "When it grows past a few megabytes it is flushed to disk."], ref: SEC.CONSTRUCT } },
  { id: "wal", kind: "cells", variant: "log", cells: 5, at: onScreen(170, -230, 5.2, 1.2), label: "log on disk (unsorted)", priority: 4,
    explain: { line: "An append-only log of every write, in arrival order", why: ["It exists only to rebuild the memtable after a crash.", "Once the memtable is flushed, its log is thrown away."], ref: SEC.CONSTRUCT } },
  sst("s1", 0, "SSTable 3 (newest)", "The most recently flushed SSTable"),
  sst("s2", 135, "SSTable 2", "An older SSTable from an earlier flush"),
  sst("s3", 270, "SSTable 1 (oldest)", "The oldest SSTable, from the first flush"),
  bloom("b1", 0, "filter 3"),
  bloom("b2", 135, "filter 2"),
  bloom("b3", 270, "filter 1"),
  { id: "reader", kind: "client", at: onScreen(-340, 135, 1.6, 1.2), label: "Get key", scale: 1.3, priority: 4,
    explain: { line: "A lookup that checks the newest data first", why: ["Memtable first, then SSTables from newest to oldest."], ref: SEC.CONSTRUCT } },
];

const links: Link[] = [
  { id: "w-mem", from: "writes", to: "mem", ops: ["write"], bend: "direct" },
  { id: "mem-wal", from: "mem", to: "wal", ops: ["write"], bend: "direct" },
  { id: "wal-mem", from: "wal", to: "mem", ops: ["read"], offset: 0.4, bend: "direct" },
  { id: "mem-s1", from: "mem", to: "s1", ops: ["write"], bend: "direct" },
  { id: "r-mem", from: "reader", to: "mem", ops: ["read"], bend: "direct" },
  // Before Bloom filters are introduced, a read goes straight to each SSTable.
  { id: "r-s1", from: "reader", to: "s1", ops: ["read"], bend: "direct" },
  { id: "r-s2", from: "reader", to: "s2", ops: ["read"], bend: "direct" },
  { id: "r-s3", from: "reader", to: "s3", ops: ["read"], bend: "direct" },
  { id: "r-b1", from: "reader", to: "b1", ops: ["read"], bend: "direct" },
  { id: "r-b2", from: "reader", to: "b2", ops: ["read"], bend: "direct" },
  { id: "r-b3", from: "reader", to: "b3", ops: ["read"], bend: "direct" },
  { id: "b1-s1", from: "b1", to: "s1", ops: ["read"], bend: "direct" },
  { id: "b2-s2", from: "b2", to: "s2", ops: ["read"], bend: "direct" },
  { id: "b3-s3", from: "b3", to: "s3", ops: ["read"], bend: "direct" },
  { id: "s2-s3", from: "s2", to: "s3", ops: ["write"], bend: "direct" },
  { id: "s1-s2", from: "s1", to: "s2", ops: ["write"], bend: "direct" },
];

const WRITE = ["writes", "mem", "wal"];
const SSTS = ["s1", "s2", "s3"];
const BLOOMS = ["b1", "b2", "b3"];
const READ = ["reader", "mem", ...BLOOMS, ...SSTS];
const full = { n: 5 };
const walFull = { n: 5, text: ARRIVALS };
// Our example filters, 4 bits each. A key hashes to three positions: lit where a bit is 1, bad where
// it is 0. One 0 is enough for "definitely not here"; all three 1 means "maybe".
const rejects = (one: number[], zero: number) => ({ n: 4, lit: one, bad: [zero] });
const maybe = (one: number[]) => ({ n: 4, lit: one });
const clear = rejects([0, 2], 3);

export const lsmEngine: SceneSpec = {
  id: "lsm-engine",
  title: "An LSM storage engine",
  entities,
  links,
  legend: ["write", "read"],
  steps: [
    step({
      id: "memtable",
      lesson: "3.4",
      name: "Memtable",
      title: "Your writes go to a sorted tree in memory",
      tag: "setup",
      show: WRITE,
      camera: { focus: WRITE },
      links: { "w-mem": "active", "mem-wal": "active" },
      flows: [{ link: "w-mem", op: "write", rate: "rps" }, { link: "mem-wal", op: "write", rate: "rps" }],
      cells: { wal: walFull },
      tags: { mem: "kept in key order", wal: "arrival order" },
      body: [
        "Keeping a sorted structure on disk is possible, but in memory it is much easier, with a red-black or AVL tree.",
        "So each write goes into that in-memory tree, the **memtable**, and is also appended to a log on disk.",
        "What happens when it fills up?",
      ],
      callout: { kind: "key", text: "Sort in memory, then write to disk in one sequential pass." },
      changed: [{ sign: "+", text: "Writes landing in two places, in key order and in arrival order" }],
    }),
    step({
      id: "flush",
      lesson: "3.4",
      name: "Flush",
      title: "A full memtable becomes an SSTable",
      tag: "solution",
      show: [...WRITE, "s1"],
      highlight: ["s1"],
      camera: { focus: [...WRITE, "s1"] },
      links: { "mem-s1": "active" },
      flows: [{ link: "mem-s1", op: "write", rate: "rps" }],
      cells: { wal: { n: 0 }, s1: { n: 5, text: [...ARRIVALS].sort(), lit: [0, 1, 2, 3, 4] } },
      tags: { mem: "past a few MB: flush", wal: "discarded" },
      body: [
        "When the memtable passes a threshold, typically a few megabytes, it is written out as an SSTable.",
        "It is already sorted, so this is one sequential write, and it becomes the newest segment.",
        "A fresh memtable takes new writes meanwhile, and the old log is discarded.",
        "But what if the server crashes before a flush?",
      ],
      callout: { kind: "key", text: "Writes reach disk only as whole sorted files, written sequentially." },
      changed: [{ sign: "+", text: "A new SSTable on disk; the old log gone" }],
    }),
    step({
      id: "crash",
      lesson: "3.4",
      name: "Crash",
      title: "A crash before the flush",
      tag: "problem",
      show: WRITE,
      down: ["mem"],
      camera: { focus: WRITE },
      links: { "wal-mem": "active" },
      flows: [{ link: "wal-mem", op: "read", rate: "rps" }],
      cells: { wal: { ...walFull, lit: [0, 1, 2, 3, 4], head: 4 } },
      tags: { wal: "replay on restart" },
      flags: [{ at: "mem", text: "Lost in the crash", level: "bad" }],
      predict: {
        question: "The server crashes while writes are still in the memtable. What brings them back?",
        options: [{ id: "log", label: "The separate log on disk" }, { id: "sst", label: "The newest SSTable" }, { id: "none", label: "Nothing: they are lost" }],
        answer: "log",
        why: "Every write was also appended to an unsorted log on disk. On restart it is replayed to rebuild the memtable.",
        ref: SEC.CONSTRUCT,
      },
      body: [
        "Memory does not survive a crash, so the newest writes vanish with the memtable.",
        "Replaying the log on restart rebuilds it.",
        "So how does a read find a key across all these files?",
      ],
      callout: { kind: "key", text: "The log turns a memory-only write into a durable one, at the cost of one append." },
      changed: [{ sign: "~", text: "The memtable is lost; the log replays" }],
    }),
    step({
      id: "read",
      lesson: "3.5",
      name: "Read",
      title: "A read walks from newest to oldest",
      tag: "setup",
      show: ["reader", "mem", ...SSTS],
      camera: { focus: ["reader", "mem", ...SSTS], phoneFocus: SSTS },
      links: { "r-mem": "active", "r-s1": "active" },
      flows: [{ link: "r-mem", op: "read", rate: "rps" }, { link: "r-s1", op: "read", rate: "rps" }],
      cells: { s1: { ...full, lit: [2], head: 2 }, s2: full, s3: full },
      tags: { mem: "miss", s1: "found" },
      chips: [{ id: "disk", label: "Disk reads (example)", metric: "present.disk", format: "int" }],
      body: [
        "A read tries the memtable first, then the newest SSTable, then older ones, and stops at the first copy it finds.",
        "This design is the Log-Structured Merge-Tree, or **LSM-tree**.",
        "As of 2017, LevelDB, RocksDB, Cassandra and HBase used engines like it.",
        "But what if the key isn't there at all?",
      ],
      callout: { kind: "key", text: "Engines built on merging and compacting sorted files are called LSM storage engines." },
      changed: [{ sign: "+", text: "A read through the cascade" }],
    }),
    step({
      id: "absent",
      lesson: "3.5",
      name: "Missing key",
      title: "A key that isn't there costs every file",
      tag: "problem",
      show: ["reader", "mem", ...SSTS],
      camera: { focus: ["reader", "mem", ...SSTS], phoneFocus: SSTS },
      links: { "r-mem": "active", "r-s1": "warn", "r-s2": "warn", "r-s3": "warn" },
      flows: [
        { link: "r-mem", op: "read", rate: "rps" },
        { link: "r-s1", op: "read", rate: "rps" },
        { link: "r-s2", op: "read", rate: "rps" },
        { link: "r-s3", op: "read", rate: "rps" },
      ],
      cells: { s1: { ...full, head: 4 }, s2: { ...full, head: 4 }, s3: { ...full, head: 4 } },
      flags: [{ at: "s3", text: "Not here either", level: "warn" }],
      chips: [{ id: "disk", label: "Disk reads, up to (example)", metric: "absent.disk", format: "int", level: "warn" }],
      body: [
        "To be sure a key doesn't exist, the engine checks the memtable and then every SSTable back to the oldest.",
        "Each check may be a disk read, so missing keys are the slow case.",
        "Could memory answer \"not here\" without touching the disk?",
      ],
      callout: { kind: "watch", text: "Absence is the hardest thing for an LSM-tree to prove." },
      changed: [{ sign: "+", text: "A read for a key that does not exist" }],
    }),
    step({
      id: "bloom",
      lesson: "3.5",
      name: "Bloom filters",
      title: "Bloom filters say: definitely not here",
      tag: "solution",
      show: ["reader", "mem", ...SSTS, ...BLOOMS],
      highlight: BLOOMS,
      // The memtable is in the focus, so the read's first arrow stays on the stage.
      camera: { focus: ["reader", "mem", ...BLOOMS, ...SSTS], phoneFocus: [...BLOOMS, ...SSTS], phoneShow: [...BLOOMS, ...SSTS] },
      links: { "r-mem": "active", "r-b1": "active", "r-b2": "active", "r-b3": "active", "b1-s1": "off", "b2-s2": "off", "b3-s3": "off" },
      flows: [
        { link: "r-b1", op: "read", rate: "rps" },
        { link: "r-b2", op: "read", rate: "rps" },
        { link: "r-b3", op: "read", rate: "rps" },
      ],
      cells: { s1: full, s2: full, s3: full, b1: clear, b2: rejects([1, 3], 0), b3: rejects([0, 3], 2) },
      tags: { reader: "get zebra (example)" },
      chips: [{ id: "disk", label: "Disk reads (example)", metric: "bloom.disk", format: "int" }],
      whatIf: {
        label: "Look up a key",
        base: "zebra: not there",
        options: [{
          id: "phantom",
          label: "phantom: not there, false maybe",
          note: "Filters 3 and 2 each find a 0. Filter 1 finds all three bits set, by other keys, so it says maybe: {bloom.phantom} disk read, and the key is not there after all (example).",
          show: ["reader", "mem", ...SSTS, ...BLOOMS],
          highlight: ["b3"],
          links: { "r-mem": "active", "r-b1": "active", "r-b2": "active", "r-b3": "active", "b1-s1": "off", "b2-s2": "off", "b3-s3": "warn" },
          flows: [{ link: "r-b1", op: "read", rate: "rps" }, { link: "r-b2", op: "read", rate: "rps" }, { link: "r-b3", op: "read", rate: "rps" }, { link: "b3-s3", op: "fail", rate: "rps" }],
          cells: { s1: full, s2: full, s3: { ...full, head: 4 }, b1: rejects([1, 3], 2), b2: rejects([0, 2], 1), b3: maybe([0, 1, 3]) },
          tags: { reader: "get phantom (example)" },
          chips: [{ id: "disk", label: "Disk reads (example)", metric: "bloom.phantom", format: "int", level: "warn" }],
          ref: SEC.PERF,
        }, {
          id: "present",
          label: "handiwork: there",
          note: "Filter 3 finds all three bits set and says maybe. SSTable 3 is newest, holds the key, and the read stops there: {bloom.present} disk read (example).",
          show: ["reader", "mem", ...SSTS, ...BLOOMS],
          highlight: ["b1", "s1"],
          links: { "r-mem": "active", "r-b1": "active", "b1-s1": "active" },
          flows: [{ link: "r-b1", op: "read", rate: "rps" }, { link: "b1-s1", op: "read", rate: "rps" }],
          cells: { s1: { ...full, head: 2 }, s2: full, s3: full, b1: maybe([0, 2, 3]), b2: { n: 4 }, b3: { n: 4 } },
          tags: { reader: "get handiwork" },
          chips: [{ id: "disk", label: "Disk reads (example)", metric: "bloom.present", format: "int" }],
          ref: SEC.PERF,
        }, {
          id: "off",
          label: "Filters off",
          note: "Without the filters, the missing key costs {absent.disk} disk reads again, one per SSTable (example cascade).",
          show: ["reader", "mem", ...SSTS],
          highlight: [],
          links: { "r-mem": "active", "r-s1": "warn", "r-s2": "warn", "r-s3": "warn" },
          flows: [{ link: "r-s1", op: "read", rate: "rps" }, { link: "r-s2", op: "read", rate: "rps" }, { link: "r-s3", op: "read", rate: "rps" }],
          cells: { s1: { ...full, head: 4 }, s2: { ...full, head: 4 }, s3: { ...full, head: 4 } },
          tags: {},
          chips: [{ id: "disk", label: "Disk reads (example)", metric: "absent.disk", format: "int", level: "warn" }],
          ref: SEC.PERF,
        }],
      },
      body: [
        "A **Bloom filter** is a memory-efficient structure that approximates which keys a set holds.",
        "It can say a key is definitely absent, so the read skips that SSTable without touching the disk.",
        "Pick a key: one 0 among its bits rules a file out, but bits other keys set can give a false maybe.",
        "Meanwhile, who tidies the growing pile of SSTables?",
      ],
      callout: { kind: "key", text: "Filters in memory spare the disk many reads for keys that are not there, though not every one." },
      changed: [{ sign: "+", text: "A Bloom filter in front of each SSTable" }],
    }),
    step({
      id: "compact",
      lesson: "3.6",
      name: "Compaction",
      title: "Compaction tidies the cascade",
      tag: "insight",
      show: SSTS,
      camera: { focus: SSTS },
      links: { "s1-s2": "active", "s2-s3": "active" },
      flows: [{ link: "s1-s2", op: "write", rate: "rps" }, { link: "s2-s3", op: "write", rate: "rps" }],
      cells: { s1: full, s2: { ...full, lit: [0, 1, 2, 3, 4] }, s3: { ...full, lit: [0, 1, 2, 3, 4] } },
      tags: { s2: "merging down", s3: "older and larger" },
      whatIf: {
        label: "Compaction strategy",
        base: "Size-tiered",
        options: [{
          id: "levelled",
          label: "Levelled",
          note: "Levelled compaction splits the key range into smaller SSTables and moves older data into separate levels. It works more incrementally and uses less disk space.",
          tags: { s1: "level 0", s2: "level 1: small key ranges", s3: "level 2" },
          ref: SEC.PERF,
        }],
      },
      body: [
        "In the background, compaction merges SSTables and drops overwritten or deleted values.",
        "With **size-tiered compaction**, newer, smaller SSTables merge into older, larger ones.",
        "As of 2017 HBase used it, LevelDB and RocksDB used levelled, and Cassandra offered both; try the Levelled option.",
        "Is appending the only way to keep keys sorted on disk?",
      ],
      callout: { kind: "key", text: "Data far larger than memory, fast range scans and sequential writes: that is why LSM-trees work." },
      changed: [{ sign: "~", text: "Small SSTables roll down into larger ones" }],
    }),
  ],
};

export const lsmEngineBlock: SceneBlock = {
  scene: lsmEngine,
  title: "Memtables, LSM-trees and Bloom filters",
  covers: ["3.4", "3.5", "3.6"],
  featured: true,
  metrics: lsmMetrics,
  source: "book",
  sourceNote: CH3_NOTE,
};
