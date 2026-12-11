// Scene "append-log" (S1; DDIA 1e, ch. 3, Data Structures That Power Your Database and Hash Indexes;
// lesson.md 1.1, 1.2, 2.1). The two-function bash database: a file you only ever append to, read by
// scanning it all, until an in-memory hash map of byte offsets turns a read into one jump.
import type { Entity, Link, Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH3_NOTE, CH3_RPS, SEC, onScreen, step } from "./step";

// Fig 3-1: the second record starts at byte 64, so the first is 64 bytes long. We give every record
// that length, so file sizes below are examples, not the book's.
export const RECORD_BYTES = 64;

export function appendLogMetrics(records: number): Metrics {
  return {
    rps: CH3_RPS,
    records,
    "scan.bytes": records * RECORD_BYTES, // db_get reads the whole file, every time
    "map.bytes": RECORD_BYTES, // with the map: one record, at a known offset
    "map.seeks": 1,
    "map.entries": 2,
    "get.lines": 3, // db_get 42 without the map reads all three lines to be sure it has the latest
  };
}

const entities: Entity[] = [
  { id: "shell", kind: "code", rows: 3, at: onScreen(-250, 30, 3, 2), label: "Shell", priority: 4,
    explain: { line: "Two bash functions: db_set and db_get", why: ["db_set adds a key and value as one line at the end of a file.", "db_get finds the last line holding that key."], ref: SEC.STRUCTURES } },
  { id: "file", kind: "cells", variant: "log", cells: 6, at: onScreen(60, 90, 6.2, 1.2), label: "database file", priority: 5,
    explain: { line: "A text file that only grows at its end", why: ["Each db_set appends a line; nothing is overwritten.", "An older value for a key stays in the file, further back.", "Appending to a file is very efficient."], ref: SEC.STRUCTURES } },
  { id: "map", kind: "table", rows: 2, tone: "memory", at: onScreen(120, -80, 2.4, 2), label: "hash map (in memory)", priority: 4,
    explain: { line: "An in-memory map from each key to its byte offset", why: ["Reading a key means one lookup here, then one jump into the file.", "Every write also updates the offset for its key."], ref: SEC.HASH } },
];

const links: Link[] = [
  { id: "shell-file", from: "shell", to: "file", ops: ["write", "read"], bend: "direct" },
  { id: "shell-map", from: "shell", to: "map", ops: ["read", "write"], bend: "direct" },
  { id: "map-file", from: "map", to: "file", ops: ["read"], bend: "direct" },
];

const LOG = ["shell", "file"];
const ALL = [...LOG, "map"];
const FIRST_TWO = ["123456", "42"];
const THREE = [...FIRST_TWO, "42"];

export const appendLog: SceneSpec = {
  id: "append-log",
  title: "The simplest database",
  entities,
  links,
  legend: ["write", "read"],
  steps: [
    step({
      id: "set",
      lesson: "1.1",
      name: "db_set",
      title: "Your first database: two shell functions",
      tag: "setup",
      show: LOG,
      camera: { focus: LOG },
      links: { "shell-file": "active" },
      flows: [{ link: "shell-file", op: "write", rate: "rps" }],
      cells: { file: { n: 2, text: FIRST_TWO, lit: [0, 1] } },
      tags: { file: "123456: London · 42: San Francisco" },
      chips: [{ id: "records", label: "Lines in the file", metric: "records", format: "int" }],
      body: [
        "To see what a storage engine does, build the smallest one yourself: two bash functions over one text file.",
        "db_set 123456 stores London's details and db_set 42 stores San Francisco's, each as one line: key, comma, value.",
        "How will you get a value back?",
      ],
      callout: { kind: "key", text: "A write is one append to the end of a file: about as cheap as writing gets." },
      changed: [{ sign: "+", text: "Two lines at the end of the file" }],
    }),
    step({
      id: "get",
      lesson: "1.1",
      name: "db_get",
      title: "A read scans the whole file",
      tag: "problem",
      show: LOG,
      camera: { focus: LOG },
      links: { "shell-file": "active" },
      flows: [{ link: "shell-file", op: "read", rate: "rps" }],
      cells: { file: { n: 2, text: FIRST_TWO, lit: [1], head: 1 } },
      tags: { file: "read from byte 0 to the end" },
      body: [
        "db_get 42 greps every line from the start of the file to the end, looking for the key.",
        "With a few lines that is instant; with millions, every lookup still reads them all.",
        "And what happens when you change a value?",
      ],
      callout: { kind: "watch", text: "Without an index, a lookup costs time in proportion to the file's size: O(n)." },
      changed: [{ sign: "+", text: "A reader head sweeping from byte 0" }],
    }),
    step({
      id: "update",
      lesson: "1.1",
      name: "Update 42",
      title: "An update is just another append",
      tag: "insight",
      show: LOG,
      camera: { focus: LOG },
      links: { "shell-file": "active" },
      flows: [{ link: "shell-file", op: "write", rate: "rps" }],
      cells: { file: { n: 3, text: THREE, stale: [1], lit: [2], head: 2 } },
      tags: { file: "old 42 stays; the last one wins" },
      body: [
        "Setting 42 again, now listing the Exploratorium, appends a third line; the old line for 42 stays where it was.",
        "So db_get keeps only the last match, which is why it ends with tail -n 1.",
        "First, though: how do you stop every read scanning the whole file?",
      ],
      callout: { kind: "key", text: "The newest value for a key is always the one nearest the end of the file." },
      changed: [{ sign: "~", text: "Two lines for 42; the last one wins" }],
    }),
    step({
      id: "cost",
      lesson: "1.2",
      name: "Index costs",
      title: "An index speeds reads and slows writes",
      tag: "problem",
      show: ALL,
      ghost: ["map"],
      camera: { focus: ALL },
      links: { "shell-file": "active" },
      flows: [{ link: "shell-file", op: "read", rate: "rps" }],
      cells: { file: { n: 6, head: 5 } },
      control: { id: "records", label: "Records in the file", min: 3, max: 10_000_000, scale: "log", input: "records", unit: "records" },
      chips: [
        { id: "records", label: "Records", metric: "records", format: "int" },
        { id: "scan", label: "Bytes read per lookup (example)", metric: "scan.bytes", format: "int", level: "warn" },
      ],
      body: [
        "To find keys quickly you need an **index**: extra data kept beside the file, pointing at where things are.",
        "It is derived from the data, so it changes how fast queries run, never what they return.",
        "But every write must update the index too, so writes get slower.",
        "So what is the simplest index you could build?",
      ],
      callout: { kind: "watch", text: "Well-chosen indexes speed up reads but slow down every write: you pick them for your queries." },
      changed: [{ sign: "+", text: "A slider that grows the file, and an index still to be designed" }],
    }),
    step({
      id: "map",
      lesson: "2.1",
      name: "Hash map",
      title: "A hash map of byte offsets",
      tag: "solution",
      show: ALL,
      highlight: ["map"],
      camera: { focus: ALL },
      links: { "shell-map": "active", "map-file": "active" },
      flows: [{ link: "shell-map", op: "read", rate: "rps" }, { link: "map-file", op: "read", rate: "rps" }],
      cells: { file: { n: 2, text: FIRST_TWO, lit: [1], head: 1, jump: true } },
      tags: { map: "123456 → 0 · 42 → 64" },
      chips: [
        { id: "seeks", label: "Disk seeks per read", metric: "map.seeks", format: "int" },
        { id: "bytes", label: "Bytes read per lookup (example)", metric: "map.bytes", format: "int" },
      ],
      predict: {
        question: "With the hash map in memory, how many disk seeks does reading one value take?",
        options: [{ id: "one", label: "One, or none if cached" }, { id: "log", label: "A few, growing slowly" }, { id: "all", label: "As many as the file has lines" }],
        answer: "one",
        why: "The map gives the value's byte offset, so the read is one jump. If that part of the file is already in the filesystem cache, it needs no disk read at all.",
        ref: SEC.HASH,
      },
      whatIf: {
        label: "The map's limits",
        base: "Map in memory",
        options: [
          {
            id: "off",
            label: "Map off",
            note: "Without the map, db_get scans from byte 0 again, so every read costs as much as the file is long.",
            show: LOG,
            links: { "shell-file": "active" },
            flows: [{ link: "shell-file", op: "read", rate: "rps" }],
            cells: { file: { n: 2, text: FIRST_TWO, lit: [1], head: 1 } },
            tags: { file: "read from byte 0 to the end" },
            chips: [{ id: "bytes", label: "Bytes read per lookup (example)", metric: "scan.bytes", format: "int", level: "warn" }],
            ref: SEC.STRUCTURES,
          },
          {
            id: "ram",
            label: "Keys exceed RAM",
            note: "Every key must fit in the map in RAM. With very many keys that fails, and a map on disk performs badly, so this design suits few keys that change often.",
            down: ["map"],
            flags: [{ at: "map", text: "Too many keys for memory", level: "bad" }],
            ref: SEC.HASH,
          },
        ],
      },
      body: [
        "Keep a hash map in memory from every key to the byte offset of its latest line: 123456 at 0, 42 at 64.",
        "A read looks up the offset, then jumps straight to it.",
        "This is essentially what Bitcask, Riak's default storage engine as of the 2017 text, does.",
      ],
      callout: { kind: "key", text: "One lookup in memory, one jump on disk: read cost no longer depends on the file's size." },
      changed: [{ sign: "+", text: "A map box beside the file, with an arrow to each line" }],
    }),
    step({
      id: "write-map",
      lesson: "2.1",
      name: "Write with map",
      title: "Each write appends and moves the pointer",
      tag: "recap",
      show: ALL,
      camera: { focus: ALL },
      links: { "shell-file": "active", "shell-map": "active" },
      flows: [{ link: "shell-file", op: "write", rate: "rps" }, { link: "shell-map", op: "write", rate: "rps" }],
      cells: { file: { n: 3, text: THREE, stale: [1], lit: [2] } },
      tags: { map: "42 → 128 (was 64)", shell: "db_set 42" },
      whatIf: {
        label: "Run a command",
        base: "db_set 42",
        options: [
          {
            id: "get",
            label: "db_get 42",
            note: "The map says 42 is at byte 128, so the read jumps there: {map.seeks} seek, and the stale line at 64 is never read.",
            show: ALL,
            highlight: ["map"],
            links: { "shell-map": "active", "map-file": "active" },
            flows: [{ link: "shell-map", op: "read", rate: "rps" }, { link: "map-file", op: "read", rate: "rps" }],
            cells: { file: { n: 3, text: THREE, stale: [1], lit: [2], head: 2, jump: true } },
            tags: { map: "42 → 128", shell: "db_get 42" },
            chips: [{ id: "lines", label: "Disk seeks", metric: "map.seeks", format: "int" }],
            ref: SEC.HASH,
          },
          {
            id: "scan",
            label: "db_get 42, map off",
            note: "With no map, db_get reads from byte 0 to the end: {get.lines} lines, the stale 42 included, and the last match wins.",
            show: LOG,
            links: { "shell-file": "active" },
            flows: [{ link: "shell-file", op: "read", rate: "rps" }],
            cells: { file: { n: 3, text: THREE, stale: [1], lit: [2], head: 2 } },
            tags: { file: "read from byte 0 to the end", shell: "db_get 42" },
            chips: [{ id: "lines", label: "Lines read", metric: "get.lines", format: "int", level: "warn" }],
            ref: SEC.STRUCTURES,
          },
        ],
      },
      body: [
        "Setting 42 again still appends one line, and now also points the map's entry for 42 at it.",
        "A write costs one append plus one map update, and a read costs one jump however long the file grows.",
        "But the file still grows forever. What stops it filling the disk?",
      ],
      callout: { kind: "key", text: "A **hash index** turns a full-file scan into one jump, as long as every key fits in RAM." },
      changed: [{ sign: "~", text: "The map's arrow for 42 swings to the last line" }],
    }),
  ],
};

export const appendLogBlock: SceneBlock = {
  scene: appendLog,
  title: "The simplest database",
  covers: ["1.1", "1.2", "2.1"],
  featured: true,
  metrics: appendLogMetrics,
  slider: 1000,
  base: 2,
  source: "book",
  sourceNote: CH3_NOTE,
};
