// Scene "summary" (DDIA 1e, ch. 3, Summary; lesson.md 9.1). The closing board: on the left, transactions
// look keys up in either school of engine (log-structured or B-tree); on the right, analytics scan
// compact column files. Same shapes as the chapter card (map.ts). Our wording, not the book's.
import type { Entity, Link, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH3_METRICS, CH3_NOTE, SEC, onScreen, step } from "./step";

const entities: Entity[] = [
  { id: "oltp", kind: "app_server", at: onScreen(-250, -140, 2, 2), label: "Transactions", priority: 4,
    explain: { line: "Many small reads and writes found by key", why: ["Each query touches only a few records, located through an index.", "Disk seek time is often what limits it."], ref: SEC.SUMMARY } },
  { id: "lsm", kind: "cells", variant: "log", cells: 5, at: onScreen(-370, 110, 5.2, 1.2), label: "Log-structured", priority: 5,
    explain: { line: "Engines that only append files and delete old ones", why: ["They turn random writes into sequential ones.", "Bitcask, LevelDB, Cassandra, HBase and Lucene belong here."], ref: SEC.SUMMARY } },
  { id: "btree", kind: "cells", variant: "page", cells: 5, at: onScreen(-130, 110, 5.2, 1.2), label: "B-tree", priority: 5,
    explain: { line: "Engines that overwrite fixed-size pages in place", why: ["Every major relational database uses B-trees.", "Many non-relational ones do too."], ref: SEC.SUMMARY } },
  { id: "olap", kind: "app_server", at: onScreen(250, -140, 2, 2), label: "Analytics", priority: 4,
    explain: { line: "Few queries, each scanning millions of rows", why: ["Business analysts send them, not end users.", "Disk bandwidth is often what limits them."], ref: SEC.SUMMARY } },
  { id: "cols", kind: "cells", variant: "column", cells: 4, rows: 1, at: onScreen(250, 110, 1.2, 4.2), label: "Column files", priority: 5,
    explain: { line: "Each column stored, and compressed, on its own", why: ["A scan reads only the columns it needs.", "Compact encoding cuts the bytes read from disk."], ref: SEC.COLUMNS } },
];

const links: Link[] = [
  { id: "o-lsm", from: "oltp", to: "lsm", ops: ["write"], bend: "direct" },
  { id: "o-btree", from: "oltp", to: "btree", ops: ["read"], bend: "direct" },
  { id: "a-cols", from: "olap", to: "cols", ops: ["read"], bend: "direct" },
];

const OLTP = ["oltp", "lsm", "btree"];
const OLAP = ["olap", "cols"];
const ALL = [...OLTP, ...OLAP];
const CELLS = { lsm: { n: 5, lit: [4] }, btree: { n: 5, lit: [2] }, cols: { n: 4, lit: [0, 1, 2, 3] } };

export const summary: SceneSpec = {
  id: "summary",
  title: "Two workloads, two schools",
  entities,
  links,
  legend: ["write", "read"],
  steps: [
    step({
      id: "board",
      lesson: "9.1",
      name: "Summary",
      title: "Two workloads, two schools of storage",
      tag: "recap",
      show: ALL,
      camera: { focus: ALL, phoneFocus: OLTP },
      links: { "o-lsm": "active", "o-btree": "active", "a-cols": "active" },
      flows: [{ link: "o-lsm", op: "write", rate: "rps" }, { link: "o-btree", op: "read", rate: "rps" }, { link: "a-cols", op: "read", rate: "rps" }],
      cells: CELLS,
      tags: { lsm: "append only", btree: "overwrite pages", cols: "compact columns" },
      predict: {
        question: "A warehouse query scans millions of rows. What usually limits it?",
        options: [{ id: "seek", label: "Disk seek time" }, { id: "bw", label: "Disk bandwidth" }, { id: "index", label: "Too few indexes" }],
        answer: "bw",
        why: "Analytic queries read huge numbers of rows, so disk bandwidth is often the bottleneck; key lookups in OLTP are usually bound by seek time instead.",
        ref: SEC.SUMMARY,
      },
      whatIf: {
        label: "Workload",
        base: "Both",
        options: [
          { id: "oltp", label: "Transactions", note: "Small lookups by key: an index finds each record, and seek time is often the limit.", show: OLTP, links: { "o-lsm": "active", "o-btree": "active" }, flows: [{ link: "o-lsm", op: "write", rate: "rps" }, { link: "o-btree", op: "read", rate: "rps" }], cells: CELLS, ref: SEC.SUMMARY },
          { id: "olap", label: "Analytics", note: "Wide scans: indexes matter less than encoding data compactly, so fewer bytes come off the disk.", show: OLAP, links: { "a-cols": "active" }, flows: [{ link: "a-cols", op: "read", rate: "rps" }], cells: CELLS, ref: SEC.SUMMARY },
        ],
      },
      body: [
        "Your store began as two shell functions, and every engine since has served one of two workloads.",
        "For transactions, log-structured engines only append, while B-trees overwrite fixed-size pages.",
        "For analytics, compact columns that cut the bytes read matter more than indexes.",
        "Try the Transactions and Analytics options to compare their limits.",
      ],
      callout: { kind: "key", text: "Know your workload: seeks and indexes for transactions, bandwidth and compact columns for analytics." },
      changed: [{ sign: "+", text: "Both workloads side by side" }],
    }),
  ],
};

export const summaryBlock: SceneBlock = {
  scene: summary,
  title: "Two workloads, two schools",
  covers: ["9.1"],
  metrics: () => CH3_METRICS,
  source: "book",
  sourceNote: CH3_NOTE,
};
