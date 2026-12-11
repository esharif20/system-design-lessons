// Chapter 3 at a glance, for the book page card. One app's queries land on the chapter's three storage
// shapes: two engines for transactions, which look keys up (log-structured and B-tree), and column
// files for analytics, which scan. Our wording, not the book's.
import type { ChapterMapSpec } from "@/src/scene/types";
import { CH3_METRICS, SEC, onScreen, step } from "./step";

const ENGINES = ["lsm", "btree"];

export const ch03Map: ChapterMapSpec & { phoneNote: string } = {
  chapter: 3,
  caption: "Two engines for looking keys up, and column files for scanning millions of rows",
  phoneNote: "Transactions look up keys (log-structured or B-tree); analytics scan columns.",
  metrics: CH3_METRICS,
  scene: {
    id: "ch03-map",
    title: "Chapter 3 at a glance",
    entities: [
      { id: "app", kind: "app_server", at: onScreen(0, -130, 2, 2), label: "Your queries", priority: 4,
        explain: { line: "Reads and writes your application sends the database", why: ["Transactions touch a few records by key.", "Analytics read a few columns of very many rows."], ref: SEC.OLTP } },
      { id: "lsm", kind: "cells", variant: "log", cells: 5, at: onScreen(-290, 60, 5.2, 1.2), label: "Log-structured", priority: 5,
        explain: { line: "Engines that only append and merge sorted files", why: ["Writes are sequential; old files are merged in the background.", "Examples include LevelDB, RocksDB and Cassandra (as of 2017)."], ref: SEC.LSM } },
      { id: "btree", kind: "cells", variant: "page", cells: 5, at: onScreen(0, 60, 5.2, 1.2), label: "B-tree", priority: 5,
        explain: { line: "Engines that overwrite fixed-size pages in place", why: ["The standard index in nearly every relational database."], ref: SEC.BTREES } },
      { id: "cols", kind: "cells", variant: "column", cells: 4, rows: 1, at: onScreen(290, 60, 1.2, 4.2), label: "Column store", priority: 5,
        explain: { line: "Each column kept in its own file", why: ["A query reads only the columns it needs.", "Values in one column compress well."], ref: SEC.COLUMNS } },
    ],
    links: [
      { id: "a-lsm", from: "app", to: "lsm", ops: ["write"], bend: "direct" },
      { id: "a-btree", from: "app", to: "btree", ops: ["write"], bend: "direct" },
      { id: "a-cols", from: "app", to: "cols", ops: ["read"], bend: "direct" },
    ],
    legend: ["write", "read"],
    steps: [
      step({
        id: "map",
        name: "At a glance",
        title: "Chapter 3 at a glance",
        tag: "recap",
        show: ["app", ...ENGINES, "cols"],
        links: { "a-lsm": "active", "a-btree": "active", "a-cols": "active" },
        flows: [
          { link: "a-lsm", op: "write", rate: "rps" },
          { link: "a-btree", op: "write", rate: "rps" },
          { link: "a-cols", op: "read", rate: "rps" },
        ],
        cells: { lsm: { n: 5, lit: [4] }, btree: { n: 5, lit: [2] }, cols: { n: 4, lit: [0, 1, 2, 3] } },
        tags: { lsm: "append, merge", btree: "update in place", cols: "scan columns" },
        camera: { focus: ["app", ...ENGINES, "cols"] },
        body: [],
        callout: { kind: "key", text: "" },
      }),
    ],
  },
};
