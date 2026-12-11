// Scene "btree-vs-lsm" (S7; DDIA 1e, ch. 3, Comparing B-Trees and LSM-Trees; lesson.md 5.1-5.3). The
// same small update fed to both engines: where each writes its bytes, how compaction rewrites them,
// and what compaction costs at the tail. The book gives no figures here: every number is our example.
import type { Entity, Link, Metrics, PaneSpec, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH3_NOTE, CH3_RPS, SEC, onScreen, step } from "./step";

const UPDATE = 100; // bytes changed by one update (ours)
const PAGE = 4096; // a whole B-tree page is written back
const REWRITES = 3; // times compaction rewrites the record in our example

export const compareMetrics = (): Metrics => ({
  rps: CH3_RPS,
  update: UPDATE,
  "b.bytes": UPDATE + PAGE, // WAL record plus the whole page: written at least twice
  "b.copies": 2,
  "l.bytes": UPDATE * 2, // log record plus its share of the memtable flush
  "l.later": UPDATE * (2 + REWRITES), // after compaction has rewritten it
  "l.one": UPDATE * 3, // after the first merge
  rewrites: REWRITES,
  "share.small": 0.1, // compaction's share of write bandwidth, small database (example)
  "share.big": 0.6, // and once the database has grown (example)
  "p50.l": 2, "p99.l": 60, // LSM latency in ms while compaction runs (example)
});

const entities: Entity[] = [
  { id: "writes", kind: "client", at: onScreen(-230, 0, 1.6, 1.2), label: "Update", scale: 1.2, priority: 4,
    explain: { line: "The same small update sent to both engines", why: ["It changes about 100 bytes of one record (our example)."], ours: true } },
  { id: "bwal", kind: "cells", variant: "log", cells: 4, at: onScreen(70, -90, 4.2, 1.2), label: "B-tree: write-ahead log", priority: 5,
    explain: { line: "The B-tree's log, written before the page", why: ["Every change is written here first, then to its page."], ref: SEC.LSM_GOOD } },
  { id: "bpage", kind: "cells", variant: "page", cells: 5, at: onScreen(70, 190, 5.2, 1.2), label: "B-tree: 4 KB page", priority: 5,
    explain: { line: "The whole page is written back for a small change", why: ["Even a few changed bytes cost a full page write.", "Some engines write the page twice, to survive a power failure mid-write."], ref: SEC.LSM_GOOD } },
  { id: "lwal", kind: "cells", variant: "log", cells: 4, at: onScreen(70, -130, 4.2, 1.2), label: "LSM: log", priority: 5,
    explain: { line: "The LSM engine's log of recent writes", why: ["It is appended to sequentially, never overwritten."], ref: SEC.SSTABLES } },
  { id: "sst", kind: "cells", variant: "log", cells: 5, at: onScreen(70, 30, 5.2, 1.2), label: "LSM: SSTables", priority: 5,
    explain: { line: "Compact sorted files, written sequentially", why: ["They are rewritten by compaction, again and again over time."], ref: SEC.LSM_GOOD } },
  { id: "compactor", kind: "app_server", variant: "worker", at: onScreen(70, 170, 2, 2), label: "compaction", priority: 4,
    explain: { line: "Background merging that shares the disk", why: ["Its writes compete with incoming writes for disk bandwidth.", "A request may wait behind an expensive compaction."], ref: SEC.LSM_BAD } },
];

const links: Link[] = [
  { id: "w-bwal", from: "writes", to: "bwal", ops: ["write"], bend: "direct" },
  { id: "w-bpage", from: "writes", to: "bpage", ops: ["write"], bend: "direct" },
  { id: "w-lwal", from: "writes", to: "lwal", ops: ["write"], bend: "direct" },
  { id: "w-sst", from: "writes", to: "sst", ops: ["write"], bend: "direct" },
  { id: "c-sst", from: "compactor", to: "sst", ops: ["write"], bend: "direct" },
];

const B = ["writes", "bwal", "bpage"];
const L = ["writes", "lwal", "sst", "compactor"];
const btreePane = (extra: Partial<PaneSpec> = {}): PaneSpec => ({
  label: "B-tree",
  show: B,
  links: { "w-bwal": "active", "w-bpage": "active" },
  flows: [{ link: "w-bwal", op: "write", rate: "rps" }, { link: "w-bpage", op: "write", rate: "rps" }],
  util: {},
  cells: { bwal: { n: 1, lit: [0] }, bpage: { lit: [0, 1, 2, 3, 4] } },
  tags: { bpage: "whole page rewritten" },
  ...extra,
});
const lsmPane = (extra: Partial<PaneSpec> = {}): PaneSpec => ({
  label: "LSM-tree",
  show: L,
  links: { "w-lwal": "active", "w-sst": "idle" },
  flows: [{ link: "w-lwal", op: "write", rate: "rps" }],
  util: {},
  cells: { lwal: { n: 1, lit: [0] }, sst: { n: 3 } },
  tags: { sst: "later: part of a flush" },
  ...extra,
});

export const compare: SceneSpec = {
  id: "btree-vs-lsm",
  title: "B-trees and LSM-trees compared",
  entities,
  links,
  legend: ["write"],
  steps: [
    step({
      id: "once",
      lesson: "5.1",
      name: "One update",
      title: "Where one small update's bytes go",
      tag: "setup",
      show: [...B, ...L],
      camera: { focus: B },
      panes: [btreePane(), lsmPane()],
      chips: [
        { id: "b", label: "B-tree bytes written (example)", metric: "b.bytes", format: "int" },
        { id: "l", label: "LSM bytes written (example)", metric: "l.bytes", format: "int" },
      ],
      predict: {
        question: "A B-tree writes every piece of data at least how many times?",
        options: [{ id: "once", label: "Once" }, { id: "twice", label: "Twice" }, { id: "never", label: "Only when its page splits" }],
        answer: "twice",
        why: "At least twice: the change goes into the write-ahead log first, then into its page, and more if the page has to split.",
        ref: SEC.LSM_GOOD,
      },
      body: [
        "In the B-tree view, the change goes to the log, then the whole page is written back, even if only a few bytes changed.",
        "In the LSM-tree view, the record is appended to the log and reaches disk again when the memtable flushes.",
        "And that is not the end of it for the LSM-tree.",
      ],
      callout: { kind: "key", text: "Neither engine writes a byte only once." },
      changed: [{ sign: "+", text: "The same update, sent to both engines" }],
    }),
    step({
      id: "amplify",
      lesson: "5.1",
      name: "Rewrites",
      title: "Compaction writes the same bytes again",
      tag: "problem",
      show: L,
      camera: { focus: L },
      // One engine on the stage: this step follows a single LSM update through its rewrites.
      links: { "w-lwal": "idle", "c-sst": "active" },
      flows: [{ link: "c-sst", op: "write", rate: "rps" }],
      cells: { lwal: { n: 1 }, sst: { n: 5, lit: [1, 2, 3] } },
      tags: { sst: "rewritten {rewrites} times (example)", writes: "one {update} B update (example)" },
      chips: [
        { id: "l", label: "LSM bytes, after compaction (example)", metric: "l.later", format: "int", level: "warn" },
        { id: "b", label: "B-tree bytes, for comparison (example)", metric: "b.bytes", format: "int" },
      ],
      whatIf: {
        label: "Follow one update",
        base: "After 3 merges",
        options: [
          {
            id: "fresh",
            label: "Just written",
            note: "The log record and the memtable flush: {l.bytes} bytes on disk so far for a {update}-byte update (example).",
            show: L,
            links: { "w-lwal": "active", "w-sst": "active" },
            flows: [{ link: "w-lwal", op: "write", rate: "rps" }, { link: "w-sst", op: "write", rate: "rps" }],
            cells: { lwal: { n: 1, lit: [0] }, sst: { n: 1, lit: [0] } },
            tags: { sst: "flushed once" },
            chips: [{ id: "l", label: "LSM bytes so far (example)", metric: "l.bytes", format: "int" }],
            ref: SEC.LSM_GOOD,
          },
          {
            id: "one",
            label: "After 1 merge",
            note: "Compaction merges that SSTable with others and writes the record out again: {l.one} bytes so far (example).",
            show: L,
            links: { "c-sst": "active" },
            flows: [{ link: "c-sst", op: "write", rate: "rps" }],
            cells: { lwal: { n: 1 }, sst: { n: 3, lit: [1] } },
            tags: { sst: "rewritten once" },
            chips: [{ id: "l", label: "LSM bytes so far (example)", metric: "l.one", format: "int" }],
            ref: SEC.LSM_GOOD,
          },
        ],
      },
      body: [
        "Over the data's lifetime, compaction and merging rewrite the LSM-tree's record several more times.",
        "One database write becoming many disk writes is **write amplification**.",
        "It matters on SSDs, whose blocks survive only a limited number of overwrites.",
        "So which engine writes less?",
      ],
      callout: { kind: "watch", text: "In a write-heavy system, every extra byte written costs throughput." },
      changed: [{ sign: "+", text: "Extra writes stacking up in the LSM-tree view" }],
    }),
    step({
      id: "wins",
      lesson: "5.2",
      name: "Where LSM wins",
      title: "Where LSM-trees win",
      tag: "insight",
      show: ["bpage", "sst"],
      camera: { focus: ["bpage", "sst"] },
      // The two files side by side, no traffic: what each leaves on disk.
      cells: { bpage: { n: 3 }, sst: { n: 5, lit: [0, 1, 2, 3, 4] } },
      tags: { bpage: "split page: space left empty", sst: "dense, compressed" },
      whatIf: {
        label: "The disk underneath",
        base: "Spinning disk",
        options: [{
          id: "ssd",
          label: "SSD",
          note: "Many SSDs' firmware is log-structured inside, turning random writes into sequential ones, so the engine's write pattern matters less. Lower write amplification and less fragmentation still help.",
          ref: SEC.LSM_GOOD,
        }],
      },
      body: [
        "LSM-trees can often take more writes, partly because their write amplification is sometimes lower.",
        "They also write compact files sequentially instead of overwriting several pages, which matters most on spinning disks.",
        "They compress better too, since B-tree pages keep unused space after splits.",
        "Try the SSD option, then ask what LSM-trees cost you.",
      ],
      callout: { kind: "key", text: "LSM-trees usually win on writes and size, but only measuring your workload tells you." },
      changed: [{ sign: "~", text: "Half-empty pages beside dense SSTables" }],
    }),
    step({
      id: "tail",
      lesson: "5.3",
      name: "Where LSM hurts",
      title: "Your requests wait behind compaction",
      tag: "problem",
      show: L,
      camera: { focus: L },
      links: { "w-sst": "warn", "c-sst": "active" },
      flows: [{ link: "c-sst", op: "write", rate: "rps" }, { link: "w-sst", op: "write", rate: "rps" }],
      cells: { sst: { n: 5, lit: [0, 1, 2, 3, 4] } },
      tags: { compactor: "{share.big|pct} of disk bandwidth (example)" },
      chips: [
        { id: "p50", label: "LSM median, during compaction (example)", metric: "p50.l", format: "ms" },
        { id: "p99", label: "LSM p99, during compaction (example)", metric: "p99.l", format: "ms", level: "warn" },
      ],
      whatIf: {
        label: "Compaction falls behind",
        base: "Configured well",
        options: [{
          id: "behind",
          label: "Misconfigured",
          note: "If writes outpace compaction, unmerged segments pile up until the disk fills, and reads check ever more files. SSTable engines typically do not slow incoming writes, so you must monitor this yourself.",
          flags: [{ at: "sst", text: "Segments pile up; disk filling", level: "bad" }],
          ref: SEC.LSM_BAD,
        }],
      },
      body: [
        "Compaction shares the disk with incoming writes, and the bigger the database, the more bandwidth it needs.",
        "Even when compaction is incremental, a request can queue behind an expensive one.",
        "B-trees can be more predictable here.",
        "Try the Misconfigured option to see compaction fall behind.",
      ],
      callout: { kind: "watch", text: "Compaction's cost shows at the tail, not in the average." },
      changed: [{ sign: "+", text: "A compactor taking a share of the disk's bandwidth" }],
    }),
    step({
      id: "once-place",
      lesson: "5.3",
      name: "One place per key",
      title: "A B-tree keeps each key in one place",
      tag: "recap",
      show: ["writes", "bpage"],
      camera: { focus: ["writes", "bpage"] },
      // Two transactions want the same key: in a B-tree the lock has one place to attach.
      links: { "w-bpage": "active" },
      flows: [{ link: "w-bpage", op: "write", rate: "rps" }],
      cells: { bpage: { lit: [2] } },
      tags: { writes: "two transactions, one key", bpage: "lock on the key's one place" },
      whatIf: {
        label: "The same key in",
        base: "B-tree",
        options: [{
          id: "lsm",
          label: "LSM-tree",
          note: "The key has copies in the log and in more than one SSTable, so there is no single place in the index to attach a lock to.",
          show: ["writes", "lwal", "sst"],
          links: {},
          flows: [],
          cells: { lwal: { n: 1, lit: [0] }, sst: { n: 5, lit: [1, 3] } },
          tags: { sst: "copies in several files" },
          chips: [],
          ref: SEC.LSM_BAD,
        }],
      },
      body: [
        "An LSM engine may hold copies of a key in several segments, while a B-tree holds it in exactly one place.",
        "That suits strong transactions: many relational databases lock ranges of keys, and those locks attach straight to the tree.",
        "B-trees are here to stay, while log-structured indexes keep gaining ground in new datastores.",
        "But how would you find a row by something other than its key?",
      ],
      callout: { kind: "key", text: "There is no quick rule for choosing: test with your workload." },
      changed: [{ sign: "~", text: "One copy versus several" }],
    }),
  ],
};

export const compareBlock: SceneBlock = {
  scene: compare,
  title: "B-trees versus LSM-trees",
  covers: ["5.1", "5.2", "5.3"],
  metrics: compareMetrics,
  source: "simulator",
  sourceNote: "Packets illustrate. Every byte count, bandwidth share and latency here is our example: the book gives no figures for either engine.",
};
