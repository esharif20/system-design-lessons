// Scene "in-memory" (S9; DDIA 1e, ch. 3, Keeping everything in memory; lesson.md 6.5). All reads come
// from RAM; the disk is only a log and snapshots for durability. The speed-up is mostly not about
// skipping disk reads, and data larger than memory is a research idea (anti-caching).
import type { Entity, Link, Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH3_NOTE, CH3_RPS, SEC, onScreen, step } from "./step";

// Every number is ours: a store of 1,000 records, counted by hand.
export function inMemoryMetrics(_slider: number): Metrics {
  return {
    rps: CH3_RPS,
    "disk.reads": 0, // reads are served from memory
    "lost.none": 1000, // a cache: everything goes
    "lost.async": 5, // the writes not yet flushed
    "lost.log": 0,
    "lost.repl": 0,
    "encode.mem": 0,
    "encode.disk": 1,
    "evicted.on": 400,
    "evicted.off": 0,
  };
}

const entities: Entity[] = [
  { id: "app", kind: "client", at: onScreen(-300, 20, 2, 2), label: "App", priority: 3,
    explain: { line: "The program reading and writing records", why: ["It sends reads and writes to the store.", "It never needs to know where the data lives."], ours: true } },
  { id: "ram", kind: "database", tone: "memory", at: onScreen(-60, 20, 2.4, 2), label: "RAM store", priority: 5,
    explain: { line: "The whole dataset held in memory", why: ["Every read is answered from memory.", "Its contents are lost on a restart unless a disk or another machine keeps a copy."], ref: SEC.MEMORY } },
  { id: "log", kind: "cells", variant: "log", cells: 6, at: onScreen(150, -60, 6.2, 1.2), label: "disk log", priority: 4,
    explain: { line: "An append-only record of every change", why: ["Disk serves only for durability, never for reads.", "Files on disk also ease backup and inspection."], ref: SEC.MEMORY } },
  { id: "snap", kind: "cells", variant: "log", cells: 3, at: onScreen(150, 60, 3.2, 1.2), label: "snapshot", priority: 4,
    explain: { line: "A periodic copy of memory written to disk", why: ["It shortens the log that must be replayed.", "On restart it reloads the state."], ref: SEC.MEMORY } },
  { id: "replica", kind: "database", at: onScreen(150, 160, 2.4, 2), label: "replica", priority: 4,
    explain: { line: "Another machine holding a copy", why: ["Replication is a way to keep data when one machine fails.", "A restarted node can reload from it."], ref: SEC.MEMORY } },
  { id: "diskdb", kind: "database", tone: "storage", at: onScreen(-60, 20, 2.4, 2), label: "disk engine", priority: 5,
    explain: { line: "A disk-based engine with plenty of memory", why: ["The operating system caches its pages in RAM.", "It may never need to read the disk at all."], ref: SEC.MEMORY } },
  { id: "pcache", kind: "cache", tone: "memory", at: onScreen(150, -60, 2.4, 2), label: "OS page cache", priority: 4,
    explain: { line: "Disk pages the OS keeps in memory", why: ["Reads served from here skip the disk.", "A disk engine gets this for free."], ref: SEC.MEMORY } },
  { id: "encode", kind: "code", rows: 2, at: onScreen(150, 60, 3, 2), label: "encode to disk form", priority: 4,
    explain: { line: "Turning in-memory structures into a disk format", why: ["Disk engines must do this work on every access.", "An in-memory database avoids it."], ref: SEC.MEMORY } },
  { id: "index", kind: "table", rows: 3, tone: "memory", at: onScreen(-60, -110, 2.4, 2), label: "index (in RAM)", priority: 4,
    explain: { line: "Keys held in memory, whatever the values do", why: ["Anti-caching still needs every index in memory.", "That is true of Bitcask too."], ref: SEC.MEMORY } },
  { id: "cold", kind: "cells", variant: "log", cells: 6, at: onScreen(150, 60, 6.2, 1.2), label: "evicted records", priority: 4,
    explain: { line: "Least recently used records moved to disk", why: ["They load back when something asks for them.", "It works per record, so it is finer than OS swapping."], ref: SEC.MEMORY } },
];

const links: Link[] = [
  { id: "app-ram", from: "app", to: "ram", ops: ["read", "write"], bend: "direct" },
  { id: "ram-log", from: "ram", to: "log", ops: ["write"], bend: "direct" },
  { id: "ram-snap", from: "ram", to: "snap", ops: ["write"], bend: "direct" },
  { id: "ram-replica", from: "ram", to: "replica", ops: ["write"], bend: "direct" },
  { id: "log-ram", from: "log", to: "ram", ops: ["read"], bend: "direct" },
  { id: "snap-ram", from: "snap", to: "ram", ops: ["read"], bend: "direct" },
  { id: "disk-cache", from: "diskdb", to: "pcache", ops: ["read"], bend: "direct" },
  { id: "disk-encode", from: "diskdb", to: "encode", ops: ["read"], bend: "direct" },
  { id: "ram-index", from: "ram", to: "index", ops: ["read"], bend: "direct" },
  { id: "ram-cold", from: "ram", to: "cold", ops: ["write"], bend: "direct" },
];

const CORE = ["app", "ram", "log"];
const WAL = ["app-ram", "ram-log"];

export const inMemory: SceneSpec = {
  id: "in-memory",
  title: "Everything in memory",
  entities,
  links,
  legend: ["read", "write"],
  steps: [
    step({
      id: "reads",
      lesson: "6.5",
      name: "Served from RAM",
      title: "What if everything fits in memory?",
      tag: "setup",
      show: CORE,
      camera: { focus: CORE },
      links: { "app-ram": "active", "ram-log": "async" },
      flows: [{ link: "app-ram", op: "read", rate: "rps" }, { link: "app-ram", op: "write", rate: "rps" }, { link: "ram-log", op: "write", rate: "rps" }],
      cells: { log: { n: 4, text: ["+a", "+b", "+c", "+d"] } },
      tags: { log: "durability only" },
      chips: [{ id: "reads", label: "Reads served from disk (example)", metric: "disk.reads", format: "int" }],
      body: [
        "Every structure so far works around disks, which are durable and cheaper per gigabyte than RAM.",
        "As RAM gets cheaper, many datasets fit wholly in memory, perhaps across several machines.",
        "Then reads are served entirely from memory, and the disk may hold only an append-only log for durability.",
        "But memory forgets on a power cut, so how much should it keep?",
      ],
      callout: { kind: "key", text: "A database with a disk log is still in-memory: the disk is only for durability, and reads are served from memory." },
      changed: [{ sign: "+", text: "A RAM store with a disk log beside it" }],
    }),
    step({
      id: "durable",
      lesson: "6.5",
      name: "Durability",
      title: "Memory forgets unless you ask it to remember",
      tag: "problem",
      show: ["ram", "log", "snap"],
      camera: { focus: ["ram", "log", "snap"] },
      links: { "ram-log": "async", "ram-snap": "async" },
      flows: [{ link: "ram-log", op: "write", rate: "rps" }, { link: "ram-snap", op: "write", rate: "rps" }],
      cells: { log: { n: 4, text: ["+a", "+b", "+c", "+d"] }, snap: { n: 3, text: ["s1", "s2", "s3"] } },
      tags: { ram: "log plus snapshots" },
      chips: [{ id: "lost", label: "Writes lost at a power cut (example)", metric: "lost.log", format: "int" }],
      whatIf: {
        label: "Durability",
        base: "Log plus snapshots",
        options: [
          {
            id: "none",
            label: "None",
            note: "Memcached and similar stores are meant purely as caches, so losing everything on restart is acceptable.",
            show: ["ram"],
            down: ["ram"],
            tags: { ram: "cache only (Memcached)" },
            flags: [{ at: "ram", text: "Restart: all data gone", level: "bad" }],
            chips: [{ id: "lost", label: "Writes lost at a power cut (example)", metric: "lost.none", format: "int", level: "bad" }],
            ref: SEC.MEMORY,
          },
          {
            id: "async",
            label: "Async disk writes",
            note: "Redis and Couchbase write to disk asynchronously, which gives only weak durability (as of the 2017 book): recent writes can be lost.",
            show: ["ram", "log"],
            links: { "ram-log": "async" },
            flows: [{ link: "ram-log", op: "write", rate: "rps" }],
            cells: { log: { n: 3, text: ["+a", "+b", "+c"] } },
            tags: { ram: "async writes (Redis, Couchbase)" },
            flags: [{ at: "log", text: "Last writes may be lost", level: "warn" }],
            chips: [{ id: "lost", label: "Writes lost at a power cut (example)", metric: "lost.async", format: "int", level: "warn" }],
            ref: SEC.MEMORY,
          },
          {
            id: "replica",
            label: "Replication",
            note: "Copies on other machines let a restarted node reload from a replica instead of from disk.",
            show: ["ram", "replica"],
            links: { "ram-replica": "active" },
            flows: [{ link: "ram-replica", op: "write", rate: "rps" }],
            tags: { ram: "copy kept on another machine" },
            chips: [{ id: "lost", label: "Writes lost at a power cut (example)", metric: "lost.repl", format: "int" }],
            ref: SEC.MEMORY,
          },
        ],
      },
      body: [
        "Memory is volatile, so each in-memory store chooses how much to keep on disk.",
        "A log records every change, and a snapshot is a periodic copy of memory that shortens replay.",
        "Other designs use battery-backed RAM or replication; try the options.",
      ],
      callout: { kind: "watch", text: "The choice between none, asynchronous writes, a log or replicas decides what survives a power cut." },
      changed: [{ sign: "+", text: "A snapshot beside the log" }],
    }),
    step({
      id: "restart",
      lesson: "6.5",
      name: "Restart",
      title: "A restart reloads the state",
      tag: "solution",
      show: ["ram", "log", "snap"],
      down: ["ram"],
      camera: { focus: ["ram", "log", "snap"] },
      links: { "log-ram": "active", "snap-ram": "active" },
      flows: [{ link: "snap-ram", op: "read", rate: "rps" }, { link: "log-ram", op: "read", rate: "rps" }],
      cells: { log: { n: 4, text: ["+a", "+b", "+c", "+d"], head: 3 }, snap: { n: 3, text: ["s1", "s2", "s3"], lit: [2] } },
      tags: { ram: "empty after a restart" },
      body: [
        "After a restart the RAM store starts empty.",
        "It loads the latest snapshot and replays the log written since, or copies its state from a replica.",
        "So if disk reads aren't the bottleneck, where does the speed come from?",
      ],
      callout: { kind: "key", text: "Disk files make recovery possible; they are not consulted while the store is running." },
      changed: [{ sign: "~", text: "The RAM store refilled from disk" }],
    }),
    step({
      id: "speed",
      lesson: "6.5",
      name: "Where speed comes from",
      title: "Where does the speed come from?",
      tag: "insight",
      show: ["diskdb", "pcache", "encode"],
      camera: { focus: ["diskdb", "pcache", "encode"] },
      links: { "disk-cache": "active", "disk-encode": "active" },
      flows: [{ link: "disk-cache", op: "read", rate: "rps" }, { link: "disk-encode", op: "read", rate: "rps" }],
      tags: { pcache: "serves reads from RAM" },
      chips: [
        { id: "disk", label: "Disk reads (example)", metric: "disk.reads", format: "int" },
        { id: "enc", label: "Encoding steps per read, disk engine (example)", metric: "encode.disk", format: "int", level: "warn" },
      ],
      predict: {
        question: "Where does an in-memory database's speed advantage mainly come from?",
        options: [{ id: "disk", label: "Skipping disk reads" }, { id: "encode", label: "Skipping disk encoding" }, { id: "cpu", label: "Faster CPUs" }],
        answer: "encode",
        why: "A disk engine with enough memory may never need to read the disk, because the OS caches its pages. The gain comes mainly from not encoding in-memory structures into a disk form.",
        ref: SEC.MEMORY,
      },
      body: [
        "This disk-based engine has enough memory that the OS page cache serves its reads.",
        "It still spends time turning in-memory structures into a disk format.",
        "VoltDB, MemSQL and TimesTen claim big speed-ups as of 2017; those are the vendors' claims.",
      ],
      callout: { kind: "key", text: "The saving is mainly skipped encoding work, and in-memory stores can offer structures that are hard to index on disk." },
      changed: [{ sign: "+", text: "A disk engine whose reads already hit the page cache" }],
    }),
    step({
      id: "anticache",
      lesson: "6.5",
      name: "Anti-caching",
      title: "Data bigger than memory",
      tag: "recap",
      show: ["ram", "index", "cold"],
      camera: { focus: ["ram", "index", "cold"] },
      links: { "ram-index": "active", "ram-cold": "async" },
      flows: [{ link: "ram-cold", op: "write", rate: "rps" }],
      cells: { cold: { n: 4, text: ["c1", "c2", "c3", "c4"] } },
      tags: { ram: "anti-caching: recent research" },
      chips: [{ id: "evicted", label: "Records evicted to disk (example)", metric: "evicted.on", format: "int" }],
      whatIf: {
        label: "Anti-caching",
        base: "Anti-caching on",
        options: [
          {
            id: "off",
            label: "Off",
            note: "Without eviction, the whole dataset must fit in RAM.",
            show: ["ram", "index"],
            flags: [{ at: "ram", text: "Dataset exceeds memory", level: "bad" }],
            down: ["ram"],
            chips: [{ id: "evicted", label: "Records evicted to disk (example)", metric: "evicted.off", format: "int", level: "bad" }],
            ref: SEC.MEMORY,
          },
        ],
      },
      body: [
        "Recent research suggests in-memory designs could handle more data than memory, an idea called **anti-caching**.",
        "Least recently used records move to disk and load back when accessed, like OS swapping but per record.",
        "The indexes must still fit in memory, as in Bitcask.",
        "Next: what about analysts asking big questions of all that data?",
      ],
      callout: { kind: "watch", text: "Anti-caching is recent research, not a settled feature, and it still needs every key in RAM." },
      changed: [{ sign: "+", text: "Cold records moved to disk" }],
    }),
  ],
};

export const inMemoryBlock: SceneBlock = {
  scene: inMemory,
  title: "Everything in memory",
  covers: ["6.5"],
  metrics: inMemoryMetrics,
  source: "book",
  sourceNote: CH3_NOTE,
};
