// Scene "compaction" (S2; DDIA 1e, ch. 3, Hash Indexes; lesson.md 2.2-2.4). The cat-video play
// counter: segments that close at a fixed size, compaction that keeps each key's latest count, and a
// background merge that swaps in a new file while reads carry on.
import type { Entity, Link, Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH3_NOTE, CH3_RPS, SEC, onScreen, step } from "./step";

// The keys of Figs 3-2 and 3-3, in the order they were appended. Each segment holds 12 records.
export const SEG1 = ["mew", "purr", "purr", "mew", "mew", "mew", "purr", "purr", "purr", "yawn", "purr", "mew"];
export const SEG2 = ["purr", "purr", "mew", "scratch", "mew", "mew", "purr", "mew", "purr", "purr", "mew", "purr"];
export const COMPACT1 = ["yawn", "mew", "purr"]; // Fig 3-2: yawn 511, mew 1082, purr 2108
export const MERGED = ["yawn", "scratch", "mew", "purr"]; // Fig 3-3: yawn 511, scratch 252, mew 1087, purr 2114

// The records an earlier one of the same key supersedes: all but each key's last.
export const staleOf = (keys: string[]): number[] => keys.flatMap((k, i) => (keys.lastIndexOf(k) === i ? [] : [i]));

export const compactionMetrics = (): Metrics => ({
  rps: CH3_RPS,
  "seg1.records": SEG1.length,
  "seg2.records": SEG2.length,
  "both.records": SEG1.length + SEG2.length,
  "compact1.records": COMPACT1.length,
  "after1.records": COMPACT1.length + SEG2.length,
  "merged.records": MERGED.length,
  "merged.maps": 1,
  "two.maps": 2,
});

const entities: Entity[] = [
  { id: "plays", kind: "client", at: onScreen(-360, 70, 1.6, 1.2), label: "Video plays", priority: 4,
    explain: { line: "Each play of a cat video bumps its count", why: ["The video's URL is the key and its play count the value.", "Few keys, each updated very often: the hash index's best case."], ref: SEC.HASH } },
  { id: "seg1", kind: "cells", variant: "log", cells: 12, rows: 2, at: onScreen(-70, -60, 6.2, 2.2), label: "segment 1", priority: 5,
    explain: { line: "A log file closed once it reached its size", why: ["A closed segment is never written again.", "It may hold many old counts for the same key."], ref: SEC.HASH } },
  { id: "seg2", kind: "cells", variant: "log", cells: 12, rows: 2, at: onScreen(-70, 200, 6.2, 2.2), label: "segment 2", priority: 5,
    explain: { line: "The segment that takes new writes now", why: ["Writes go to the newest segment once the old one closes.", "It has its own in-memory hash map of offsets."], ref: SEC.HASH } },
  { id: "merger", kind: "app_server", variant: "worker", at: onScreen(240, 70, 2, 2), label: "merge thread", priority: 4,
    explain: { line: "A background thread that compacts and merges segments", why: ["It writes its output to a new file, never into old segments.", "Reads and writes carry on against the old files meanwhile."], ref: SEC.HASH } },
  { id: "out", kind: "cells", variant: "log", cells: 4, at: onScreen(470, 70, 4.2, 1.2), label: "merged segment", priority: 5,
    explain: { line: "The new file: one record per key", why: ["Only each key's most recent value survives the merge.", "Once it is complete, reads switch to it and old files go."], ref: SEC.HASH } },
  { id: "reader", kind: "client", at: onScreen(220, 300, 1.6, 1.2), label: "Read mew", priority: 4,
    explain: { line: "A lookup for one key across segments", why: ["It checks the newest segment's hash map first, then older ones."], ref: SEC.HASH } },
];

const links: Link[] = [
  { id: "plays-seg1", from: "plays", to: "seg1", ops: ["write"], bend: "direct" },
  { id: "plays-seg2", from: "plays", to: "seg2", ops: ["write"], bend: "direct" },
  { id: "seg1-merger", from: "seg1", to: "merger", ops: ["read"], bend: "direct" },
  { id: "seg2-merger", from: "seg2", to: "merger", ops: ["read"], bend: "direct" },
  { id: "merger-out", from: "merger", to: "out", ops: ["write"], bend: "direct" },
  { id: "reader-seg2", from: "reader", to: "seg2", ops: ["read"], bend: "direct" },
  { id: "reader-out", from: "reader", to: "out", ops: ["read"], bend: "direct" },
];

const SEGS = ["plays", "seg1", "seg2"];
const MERGE = ["seg1", "seg2", "merger", "out"];
const seg1 = { n: 12, text: SEG1 };
const seg2 = { n: 12, text: SEG2 };

export const compaction: SceneSpec = {
  id: "compaction",
  title: "Segments, compaction and merging",
  entities,
  links,
  legend: ["write", "read"],
  steps: [
    step({
      id: "fill",
      lesson: "2.2",
      name: "Fill a segment",
      title: "Your cat-video counter fills segment 1",
      tag: "setup",
      show: ["plays", "seg1"],
      camera: { focus: ["plays", "seg1"] },
      links: { "plays-seg1": "active" },
      flows: [{ link: "plays-seg1", op: "write", rate: "rps" }],
      cells: { seg1: { ...seg1, lit: [11] } },
      tags: { seg1: "last: mew 1082" },
      chips: [{ id: "disk", label: "Records on disk (Fig 3-2)", metric: "seg1.records", format: "int" }],
      body: [
        "Your app counts plays of cat videos: every play of mew, purr or yawn appends its new count.",
        "Most of the file is soon out of date, and appending forever would fill the disk.",
        "So the log is cut into **segments**, and a segment closes when it reaches a set size.",
      ],
      callout: { kind: "key", text: "An append-only log needs a way to shed what is out of date." },
      changed: [{ sign: "+", text: "Twelve records in segment 1" }],
    }),
    step({
      id: "seal",
      lesson: "2.2",
      name: "Seal it",
      title: "Segment 1 closes; writes move on",
      tag: "setup",
      show: SEGS,
      camera: { focus: SEGS },
      links: { "plays-seg2": "active", "plays-seg1": "off" },
      flows: [{ link: "plays-seg2", op: "write", rate: "rps" }],
      cells: { seg1: seg1, seg2: { ...seg2, lit: [11] } },
      tags: { seg1: "closed: read-only", seg2: "takes new writes" },
      chips: [{ id: "disk", label: "Records on disk (Figs 3-2, 3-3)", metric: "both.records", format: "int" }],
      body: [
        "When segment 1 reaches its size it closes, and new plays go to segment 2.",
        "A closed segment is never modified again.",
        "So a background thread can safely read it while writes carry on. What can it do with it?",
      ],
      callout: { kind: "key", text: "Immutable files make background work safe." },
      changed: [{ sign: "+", text: "Segment 2 beside a read-only segment 1" }],
    }),
    step({
      id: "compact",
      lesson: "2.2",
      name: "Compact",
      title: "Compaction keeps each key's latest count",
      tag: "solution",
      show: ["seg1", "merger", "out"],
      camera: { focus: ["seg1", "merger", "out"] },
      links: { "seg1-merger": "active", "merger-out": "active" },
      flows: [{ link: "seg1-merger", op: "read", rate: "rps" }, { link: "merger-out", op: "write", rate: "rps" }],
      cells: { seg1: { ...seg1, stale: staleOf(SEG1) }, out: { n: 3, text: COMPACT1, lit: [0, 1, 2] } },
      tags: { out: "yawn 511 · mew 1082 · purr 2108" },
      chips: [{ id: "disk", label: "Records, segment 1 compacted (Fig 3-2)", metric: "compact1.records", format: "int" }],
      body: [
        "**Compaction** throws away duplicate keys and keeps only the latest value of each.",
        "Segment 1's twelve records shrink to three: yawn 511, mew 1082 and purr 2108.",
        "Small compacted segments can then be combined. How?",
      ],
      callout: { kind: "key", text: "A compacted segment holds one record per key, so it is far smaller than the log it came from." },
      changed: [{ sign: "−", text: "Nine superseded counts" }],
    }),
    step({
      id: "merge",
      lesson: "2.2",
      name: "Merge",
      title: "Merge segments in the background",
      tag: "solution",
      show: MERGE,
      camera: { focus: MERGE, phoneFocus: ["seg2", "merger", "out"] },
      links: { "seg1-merger": "active", "seg2-merger": "active", "merger-out": "active" },
      flows: [
        { link: "seg1-merger", op: "read", rate: "rps" },
        { link: "seg2-merger", op: "read", rate: "rps" },
        { link: "merger-out", op: "write", rate: "rps" },
      ],
      cells: { seg1: { ...seg1, stale: staleOf(SEG1) }, seg2: { ...seg2, stale: staleOf(SEG2) }, out: { n: 4, text: MERGED } },
      tags: { out: "a new file" },
      body: [
        "Compacted segments are small, so several can be merged in the same pass.",
        "The merge writes a new file, while reads and writes carry on with the old segments.",
        "Until it finishes, which segment does a read use?",
      ],
      callout: { kind: "key", text: "Nothing pauses for a merge." },
      changed: [{ sign: "+", text: "The merge thread reads both segments" }],
    }),
    step({
      id: "read",
      lesson: "2.2",
      name: "Read mew",
      title: "A read checks the newest segment first",
      tag: "insight",
      show: ["reader", "seg1", "seg2"],
      camera: { focus: ["reader", "seg1", "seg2"] },
      links: { "reader-seg2": "active" },
      flows: [{ link: "reader-seg2", op: "read", rate: "rps" }],
      cells: { seg1: seg1, seg2: { ...seg2, lit: [10], head: 10, jump: true } },
      tags: { seg2: "newest map: mew found", seg1: "not checked" },
      chips: [{ id: "maps", label: "Hash maps to check, at most", metric: "two.maps", format: "int" }],
      body: [
        "Each segment has its own in-memory hash map of offsets.",
        "To find mew, check the newest segment's map, and only if the key is missing there, the next older one.",
      ],
      callout: { kind: "key", text: "Merging keeps the segment count low, so a read checks only a few maps." },
      changed: [{ sign: "+", text: "A read for mew" }],
    }),
    step({
      id: "switch",
      lesson: "2.2",
      name: "Switch",
      title: "Switch to the merged file, delete the old",
      tag: "recap",
      show: [...MERGE, "reader"],
      ghost: ["seg1", "seg2"],
      highlight: ["out"],
      camera: { focus: ["merger", "out", "reader"] },
      links: { "reader-out": "active" },
      flows: [{ link: "reader-out", op: "read", rate: "rps" }],
      cells: { out: { n: 4, text: MERGED, lit: [2] } },
      tags: { out: "yawn 511 · scratch 252 · mew 1087 · purr 2114" },
      chips: [{ id: "disk", label: "Records on disk (Fig 3-3)", metric: "merged.records", format: "int" }],
      body: [
        "When the merge finishes, reads switch to the new segment and the old files are deleted.",
        "Twenty-four records became four: yawn 511, scratch 252, mew 1087 and purr 2114.",
        "That is the sketch. What does a real engine still have to handle?",
      ],
      callout: { kind: "key", text: "Disk use climbs with every write and drops at every merge, and reads never pause." },
      changed: [{ sign: "~", text: "Two segments replaced by one merged file" }],
    }),
    step({
      id: "real",
      lesson: "2.3",
      name: "Real details",
      title: "What a real engine still has to handle",
      tag: "insight",
      show: ["plays", "seg2", "reader"],
      camera: { focus: ["plays", "seg2", "reader"], phoneFocus: ["seg2", "reader"] },
      links: { "plays-seg2": "active", "reader-seg2": "active" },
      flows: [{ link: "plays-seg2", op: "write", rate: "rps" }, { link: "reader-seg2", op: "read", rate: "rps" }],
      cells: { seg2: seg2 },
      tags: { plays: "one writer thread", reader: "many readers" },
      whatIf: {
        label: "What a real engine must handle",
        base: "One writer, many readers",
        options: [
          {
            id: "delete",
            label: "Delete scratch",
            note: "Deleting appends a special record, a tombstone. When segments merge, it tells the merge to drop every earlier value for scratch.",
            cells: { seg2: { ...seg2, bad: [3] } },
            tags: { seg2: "tombstone for scratch" },
            ref: SEC.HASH,
          },
          {
            id: "crash",
            label: "Restart after a crash",
            note: "The in-memory maps are lost. Rebuilding them by reading every segment is slow, so Bitcask stores a snapshot of each segment's map on disk to load instead.",
            down: ["reader"],
            flags: [{ at: "seg2", text: "Maps lost: rebuild or load snapshot", level: "warn" }],
            ref: SEC.HASH,
          },
          {
            id: "torn",
            label: "Torn write",
            note: "The database may crash halfway through appending a record. Bitcask's files carry checksums, so such corrupted parts are found and ignored.",
            cells: { seg2: { ...seg2, bad: [11] } },
            flags: [{ at: "seg2", text: "Checksum fails: record skipped", level: "bad" }],
            ref: SEC.HASH,
          },
        ],
      },
      body: [
        "A real engine stores records in binary: a length in bytes, then the raw bytes, so nothing needs escaping.",
        "Writes are appended in strict order, so a common choice is one writer thread.",
        "Segments never change once written, so many threads can read them at once.",
        "Try the options for deletes, crashes and half-written records.",
      ],
      callout: { kind: "key", text: "Immutability does the hard work: concurrency and crash recovery both get simpler." },
      changed: [{ sign: "+", text: "One writer thread, many readers" }],
    }),
    step({
      id: "why",
      lesson: "2.4",
      name: "Why append",
      title: "Why append instead of overwrite?",
      tag: "insight",
      show: SEGS,
      camera: { focus: SEGS },
      links: { "plays-seg2": "active" },
      flows: [{ link: "plays-seg2", op: "write", rate: "rps" }],
      cells: { seg1: { ...seg1, stale: staleOf(SEG1) }, seg2: seg2 },
      body: [
        "Appending and merging are sequential writes, much faster than random writes on spinning disks and somewhat better on SSDs too.",
        "Crash recovery is simpler, because no value is left half old and half new.",
        "Merging old segments also stops the files fragmenting.",
        "So is a hash index all you need?",
      ],
      callout: { kind: "key", text: "An append-only log looks wasteful, yet it is the faster and safer choice." },
      changed: [{ sign: "~", text: "The same segments, seen as sequential writes" }],
    }),
    step({
      id: "limits",
      lesson: "2.4",
      name: "Limits",
      title: "A question for your hash index",
      tag: "problem",
      show: ["reader", "seg2"],
      camera: { focus: ["reader", "seg2"] },
      links: { "reader-seg2": "warn" },
      flows: [{ link: "reader-seg2", op: "read", rate: "rps" }],
      cells: { seg2: { ...seg2, lit: [0, 2, 3, 6, 9, 11] } },
      tags: { reader: "kitty00000 to kitty99999?" },
      flags: [{ at: "seg2", text: "Each key looked up on its own", level: "warn" }],
      predict: {
        question: "Can a hash index quickly find every key from kitty00000 to kitty99999?",
        options: [{ id: "no", label: "No, one lookup per key" }, { id: "yes", label: "Yes, keys are near each other" }, { id: "half", label: "Only after a merge" }],
        answer: "no",
        why: "A hash map scatters keys, so a range has no order to follow: each of the keys has to be looked up separately.",
        ref: SEC.HASH,
      },
      body: [
        "The hash map must fit in memory; one kept on disk needs lots of random access, is costly to grow, and handles collisions awkwardly.",
        "And a range from kitty00000 to kitty99999 means looking up every key separately.",
        "What if the segments kept their keys in order?",
      ],
      callout: { kind: "watch", text: "Hash indexes need few enough keys for RAM, and give up range queries." },
      changed: [{ sign: "+", text: "A range query" }],
    }),
  ],
};

export const compactionBlock: SceneBlock = {
  scene: compaction,
  title: "Segments and compaction",
  covers: ["2.2", "2.3", "2.4"],
  metrics: compactionMetrics,
  source: "book",
  sourceNote: CH3_NOTE,
};
