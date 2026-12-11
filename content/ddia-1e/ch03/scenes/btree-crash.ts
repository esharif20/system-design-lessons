// Scene "btree-crash" (S6; DDIA 1e, ch. 3, Making B-trees reliable; lesson.md 4.4). The split of Fig
// 3-7 is three page writes; a crash between them leaves an orphan page, a write-ahead log makes the
// change recoverable, and latches keep a reader from seeing the tree half-built.
import type { Entity, Link, Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH3_NOTE, CH3_RPS, SEC, onScreen, step } from "./step";

export const btreeCrashMetrics = (): Metrics => ({ rps: CH3_RPS, "split.writes": 3, "crash.writes": 1 });

const page = (id: string, X: number, Y: number, n: number, label: string, line: string, why: string): Entity => ({
  id, kind: "cells", variant: "page", cells: n, at: onScreen(X, Y, n + 0.2, 1.2), label, priority: 5,
  explain: { line, why: [why], ref: SEC.RELIABLE },
});

const entities: Entity[] = [
  { id: "writer", kind: "app_server", variant: "worker", at: onScreen(-170, -190, 2, 2), label: "writer thread", priority: 4,
    explain: { line: "The thread inserting 334 into the tree", why: ["Its split overwrites several pages, one after another."], ref: SEC.RELIABLE } },
  { id: "wal", kind: "cells", variant: "log", cells: 5, at: onScreen(-250, 20, 5.2, 1.2), label: "write-ahead log", priority: 5,
    explain: { line: "An append-only file of every change, written first", why: ["Each change to the tree is logged before any page is touched.", "After a crash it brings the tree back to a consistent state."], ref: SEC.RELIABLE } },
  page("parent", 20, -30, 4, "parent page", "The page that must point at both halves", "It needs the new boundary 337 to find the second half."),
  page("left", -100, 140, 3, "left half", "The first half of the split leaf", "A split leaves two half-full pages where one full page was."),
  page("right", 150, 140, 3, "right half", "The second half of the split leaf", "Until the parent is rewritten, nothing points at it."),
  { id: "reader", kind: "app_server", variant: "worker", tone: "neutral", at: onScreen(210, -190, 2, 2), label: "reader thread", priority: 4,
    explain: { line: "Another thread looking up keys at the same time", why: ["It could read the tree while a split is half done."], ref: SEC.RELIABLE } },
];

const links: Link[] = [
  { id: "w-wal", from: "writer", to: "wal", ops: ["write"], bend: "direct" },
  { id: "w-parent", from: "writer", to: "parent", ops: ["write"], bend: "direct" },
  { id: "w-left", from: "writer", to: "left", ops: ["write"], bend: "direct" },
  { id: "p-left", from: "parent", to: "left", ops: ["read"], bend: "direct" },
  { id: "p-right", from: "parent", to: "right", ops: ["read"], bend: "direct" },
  { id: "r-parent", from: "reader", to: "parent", ops: ["read"], bend: "direct" },
];

const PAGES = ["parent", "left", "right"];
const OLD_PARENT = { n: 3, text: ["310", "333", "345"] };
const NEW_PARENT = { n: 4, text: ["310", "333", "337", "345"] };
const LEFT = { n: 3, text: ["333", "334", "335"] };
const RIGHT = { n: 3, text: ["337", "340", "342"] };
const WAL = ["left", "right", "parent"];

export const btreeCrash: SceneSpec = {
  id: "btree-crash",
  title: "Making B-trees reliable",
  entities,
  links,
  legend: ["write", "read"],
  steps: [
    step({
      id: "three",
      lesson: "4.4",
      name: "Three writes",
      title: "One split, three page writes",
      tag: "setup",
      show: ["writer", ...PAGES],
      camera: { focus: ["writer", ...PAGES] },
      links: { "w-parent": "active", "w-left": "active", "p-left": "idle", "p-right": "idle" },
      flows: [{ link: "w-left", op: "write", rate: "rps" }, { link: "w-parent", op: "write", rate: "rps" }],
      cells: { parent: { ...NEW_PARENT, lit: [2] }, left: { ...LEFT, lit: [1] }, right: { ...RIGHT, lit: [0, 1, 2] } },
      chips: [{ id: "writes", label: "Pages overwritten for one insert", metric: "split.writes", format: "int" }],
      body: [
        "Your insert of 334 split a full leaf, so three pages change: both halves and their parent.",
        "Each is a separate overwrite on disk, and they cannot all happen at once.",
        "What if the power fails part-way?",
      ],
      callout: { kind: "watch", text: "A B-tree's basic write overwrites pages in place, the opposite of an LSM-tree." },
      changed: [{ sign: "+", text: "The split of Fig 3-7, as three writes" }],
    }),
    step({
      id: "crash",
      lesson: "4.4",
      name: "Crash",
      title: "A crash after the first write",
      tag: "problem",
      show: ["writer", ...PAGES],
      down: ["writer"],
      camera: { focus: ["writer", ...PAGES] },
      links: { "p-left": "idle", "p-right": "cut" },
      cells: { parent: OLD_PARENT, left: LEFT, right: { ...RIGHT, bad: [0, 1, 2] } },
      flags: [{ at: "right", text: "Orphan: no parent points here", level: "bad" }],
      chips: [{ id: "writes", label: "Writes done before the crash (example)", metric: "crash.writes", format: "int", level: "bad" }],
      predict: {
        question: "The database crashes after writing only some of a split's pages. What can go wrong?",
        options: [{ id: "orphan", label: "A page no parent points to" }, { id: "slow", label: "Only slower lookups" }, { id: "fine", label: "Nothing: pages are atomic" }],
        answer: "orphan",
        why: "The index is left corrupted: for example, a freshly written page that no parent points to, so its keys can no longer be found.",
        ref: SEC.RELIABLE,
      },
      body: [
        "Here the power fails after the new page is written but before its parent is.",
        "The parent has no boundary 337, so the new page is an orphan that nothing points to.",
        "How can the database repair that on restart?",
      ],
      callout: { kind: "watch", text: "A half-finished multi-page write corrupts the index." },
      changed: [{ sign: "−", text: "The parent's update never happened" }],
    }),
    step({
      id: "wal",
      lesson: "4.4",
      name: "Write-ahead log",
      title: "Log the change before touching pages",
      tag: "solution",
      show: ["writer", "wal", ...PAGES],
      highlight: ["wal"],
      camera: { focus: ["writer", "wal", ...PAGES], phoneFocus: ["writer", "wal", "parent"], phoneShow: ["writer", "wal", "parent"] },
      links: { "w-wal": "active", "w-parent": "active", "p-left": "idle", "p-right": "idle" },
      flows: [{ link: "w-wal", op: "write", rate: "rps" }, { link: "w-parent", op: "write", rate: "rps" }],
      cells: { wal: { n: 3, text: WAL, lit: [0, 1, 2] }, parent: NEW_PARENT, left: LEFT, right: RIGHT },
      tags: { wal: "replayed after a crash" },
      whatIf: {
        label: "Other ways to stay consistent",
        base: "Write-ahead log",
        options: [
          {
            id: "cow",
            label: "Copy-on-write",
            note: "LMDB, for one, skips the overwrite and the log: a changed page goes to a new place, and new versions of its parents point at it. The old pages stay untouched until the new parents are in place (our framing).",
            show: ["writer", ...PAGES],
            links: { "w-parent": "active", "p-left": "idle", "p-right": "idle" },
            flows: [{ link: "w-parent", op: "write", rate: "rps" }],
            tags: { parent: "new copy, new place" },
            ref: SEC.BOPT,
          },
          {
            id: "lsm",
            label: "A log-structured engine",
            note: "An LSM engine never overwrites in place: it merges segments in the background and swaps old ones for new ones atomically, so a crash leaves either the old files or the new.",
            show: ["writer", "wal"],
            links: { "w-wal": "active" },
            flows: [{ link: "w-wal", op: "write", rate: "rps" }],
            tags: { wal: "append only" },
            ref: SEC.RELIABLE,
          },
        ],
      },
      body: [
        "Before changing any page, append the change to a **write-ahead log**, also called a redo log.",
        "After a crash, the database replays the log to bring the tree back to a consistent state.",
        "Crashes are one danger; other threads are another.",
      ],
      callout: { kind: "key", text: "The log is appended first, so the pages can always be repaired from it." },
      changed: [{ sign: "+", text: "A log file beside the pages" }],
    }),
    step({
      id: "latch",
      lesson: "4.4",
      name: "Latches",
      title: "Latches keep readers off a half-built tree",
      tag: "insight",
      show: ["writer", "reader", ...PAGES],
      camera: { focus: ["writer", "reader", ...PAGES], phoneFocus: ["reader", ...PAGES] },
      links: { "w-parent": "active", "r-parent": "warn", "p-left": "idle", "p-right": "idle" },
      flows: [{ link: "w-parent", op: "write", rate: "rps" }],
      cells: { parent: { ...OLD_PARENT, lit: [0, 1, 2] }, left: LEFT, right: RIGHT },
      tags: { parent: "latched", reader: "waits" },
      body: [
        "Another thread could read the tree mid-split and see it inconsistent.",
        "So the tree's structures are protected by **latches**, lightweight locks.",
        "Log-structured engines need less of this, since they merge in the background and swap whole segments atomically.",
        "Over the years, B-trees have gathered many refinements.",
      ],
      callout: { kind: "key", text: "Overwriting in place needs both a log for crashes and latches for concurrency." },
      changed: [{ sign: "+", text: "A second thread, held by a latch" }],
    }),
  ],
};

export const btreeCrashBlock: SceneBlock = {
  scene: btreeCrash,
  title: "Making B-trees reliable",
  covers: ["4.4"],
  metrics: btreeCrashMetrics,
  source: "book",
  sourceNote: CH3_NOTE,
};
