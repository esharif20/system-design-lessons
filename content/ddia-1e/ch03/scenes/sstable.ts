// Scene "sstable" (S3; DDIA 1e, ch. 3, SSTables and LSM-Trees; lesson.md 3.1-3.3). Segments sorted by
// key: merged like mergesort with one pointer per file (Fig 3-4), then searched through a sparse
// in-memory index that holds only some keys (Fig 3-5).
import type { Entity, Link, Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH3_NOTE, CH3_RPS, SEC, onScreen, step } from "./step";

// Fig 3-4's merged output, in key order. Every key starts "hand", so the cells show the rest.
export const MERGED = ["handbag", "handcuffs", "handful", "handicap", "handiwork", "handkerchief", "handlebars", "handoff", "handprinted"];
export const cellText = (k: string): string => `-${k.slice(4, 10)}`;
// Where handful sits in each sorted input segment (Fig 3-4): segment 3, the newest, wins.
const HANDFUL = { s1: 1, s2: 1, s3: 0 };
// Fig 3-5's file, from the handbag entry to the handsome entry: handiwork lies between them.
export const FILE = ["handbag", "handcuffs", "handful", "handicap", "handiwork", "handkerchief", "handsome"];

// Index sizes for an example file: 1,000,000 records of about 100 bytes, one index key per 4 KB block.
const KEYS = 1_000_000, RECORD = 100, BLOCK = 4096;

export const sstableMetrics = (): Metrics => ({
  rps: CH3_RPS,
  "merged.keys": MERGED.length,
  "index.full": KEYS,
  "index.sparse": Math.ceil((KEYS * RECORD) / BLOCK),
  "scan.records": FILE.indexOf("handiwork") + 1,
});

const strip = (n: number) => ({ kind: "cells" as const, variant: "log" as const, cells: n });

const entities: Entity[] = [
  { id: "s1", ...strip(6), at: onScreen(-200, -130, 6.2, 1.2), label: "segment 1 (oldest)", priority: 5,
    explain: { line: "A segment file kept sorted by key", why: ["Each key appears only once within a merged segment.", "Each segment holds the writes from one period, so a later segment holds newer values."], ref: SEC.SSTABLES } },
  { id: "s2", ...strip(6), at: onScreen(-200, 20, 6.2, 1.2), label: "segment 2", priority: 5,
    explain: { line: "A sorted segment written after segment 1", why: ["Where it shares a key with segment 1, its value is newer."], ref: SEC.SSTABLES } },
  { id: "s3", ...strip(6), at: onScreen(-200, 170, 6.2, 1.2), label: "segment 3 (newest)", priority: 5,
    explain: { line: "The most recently written sorted segment", why: ["Its values win over the same keys in older segments."], ref: SEC.SSTABLES } },
  { id: "merger", kind: "app_server", variant: "worker", at: onScreen(110, 40, 2, 2), label: "merge", priority: 4,
    explain: { line: "Reads the inputs side by side, like mergesort", why: ["It copies the smallest current key to the output, then moves on.", "It needs one pointer per file, so files may exceed memory."], ref: SEC.SSTABLES } },
  { id: "out", ...strip(9), at: onScreen(170, 300, 9.2, 1.2), label: "merged segment", priority: 5,
    explain: { line: "The merged file, still sorted by key", why: ["Each key appears once, with its newest value."], ref: SEC.SSTABLES } },
  { id: "index", kind: "table", rows: 4, tone: "memory", at: onScreen(-200, -60, 2.4, 2), label: "sparse index (in memory)", priority: 4,
    explain: { line: "Some keys and their offsets, not every key", why: ["Sorting means any key lies between two indexed neighbours.", "One key every few kilobytes is enough."], ref: SEC.SSTABLES } },
  { id: "file", ...strip(7), at: onScreen(120, 80, 7.2, 1.2), label: "SSTable on disk", priority: 5,
    explain: { line: "A sorted segment file of key-value records", why: ["Reads jump to an indexed key and scan forward from there."], ref: SEC.SSTABLES } },
  { id: "reader", kind: "client", at: onScreen(-260, 140, 1.6, 1.2), label: "Find handiwork", priority: 4,
    explain: { line: "Looking up handiwork, whose offset is not indexed", why: ["It jumps to handbag's offset and scans forward from there."], ref: SEC.SSTABLES } },
];

const links: Link[] = [
  { id: "s1-m", from: "s1", to: "merger", ops: ["read"], bend: "direct" },
  { id: "s2-m", from: "s2", to: "merger", ops: ["read"], bend: "direct" },
  { id: "s3-m", from: "s3", to: "merger", ops: ["read"], bend: "direct" },
  { id: "m-out", from: "merger", to: "out", ops: ["write"], bend: "direct" },
  { id: "r-index", from: "reader", to: "index", ops: ["read"], bend: "direct" },
  { id: "index-file", from: "index", to: "file", ops: ["read"], bend: "direct" },
];

const INPUTS = ["s1", "s2", "s3"];
const MERGE = [...INPUTS, "merger", "out"];
const LOOKUP = ["reader", "index", "file"];
const mergeLinks = { "s1-m": "active", "s2-m": "active", "s3-m": "active", "m-out": "active" } as const;
const mergeFlows = [
  { link: "s1-m", op: "read" as const, rate: "rps" },
  { link: "s2-m", op: "read" as const, rate: "rps" },
  { link: "s3-m", op: "read" as const, rate: "rps" },
  { link: "m-out", op: "write" as const, rate: "rps" },
];
const handful = (lit: boolean) => Object.fromEntries(INPUTS.map((id) => {
  const i = HANDFUL[id as keyof typeof HANDFUL];
  const text: string[] = [];
  text[i] = "-ful";
  return [id, { n: 6, text, ...(lit ? { lit: [i] } : {}), ...(lit && id !== "s3" ? { stale: [i] } : {}) }];
}));
// Fig 3-4's three input segments, keys only, each sorted. Stepping the merge moves one pointer per file.
export const SEGMENTS: Record<"s1" | "s2" | "s3", string[]> = {
  s1: ["handbag", "handful", "handicap", "handkerchief", "handlebars", "handprinted"],
  s2: ["handcuffs", "handful", "handicap", "handiwork", "handkerchief", "handprinted"],
  s3: ["handful", "handicap", "handiwork", "handlebars", "handoff", "handprinted"],
};
// After `k` merge steps: each file's pointer, the cell each step took from (lit) or dropped (stale,
// an older copy of a clashing key), and the output so far. Newest segment wins a clash.
export function mergeAt(k: number) {
  const at = { s1: 0, s2: 0, s3: 0 };
  const took: Record<string, number[]> = { s1: [], s2: [], s3: [] };
  const dropped: Record<string, number[]> = { s1: [], s2: [], s3: [] };
  const out: string[] = [];
  for (let i = 0; i < k; i++) {
    const fronts = INPUTS.filter((id) => at[id as keyof typeof at] < 6).map((id) => ({ id, key: SEGMENTS[id as keyof typeof SEGMENTS][at[id as keyof typeof at]] }));
    if (!fronts.length) break;
    for (const id of INPUTS) { took[id] = []; dropped[id] = []; }
    const min = fronts.reduce((a, b) => (b.key < a.key ? b : a)).key;
    const same = fronts.filter((f) => f.key === min);
    const win = same[same.length - 1]; // INPUTS run oldest to newest
    for (const f of same) {
      const pos = at[f.id as keyof typeof at];
      (f === win ? took : dropped)[f.id] = [pos];
      at[f.id as keyof typeof at] = pos + 1;
    }
    out.push(min);
  }
  return { at, took, dropped, out };
}
const mergeView = (k: number) => {
  const m = mergeAt(k);
  const segs = Object.fromEntries(INPUTS.map((id) => [id, { n: 6, text: SEGMENTS[id as keyof typeof SEGMENTS].map(cellText), head: Math.min(5, m.at[id as keyof typeof m.at]), jump: true, lit: m.took[id], stale: m.dropped[id] }]));
  return { ...segs, out: { n: m.out.length, text: m.out.map(cellText), lit: m.out.length ? [m.out.length - 1] : [] } };
};
const STEPS = [1, 2, 3, 4];

const fileText = FILE.map((k) => (k === "handbag" || k === "handiwork" || k === "handsome" ? cellText(k) : ""));

export const sstable: SceneSpec = {
  id: "sstable",
  title: "Sorted segments: SSTables",
  entities,
  links,
  legend: ["read", "write"],
  steps: [
    step({
      id: "sorted",
      lesson: "3.1",
      name: "Sort the segments",
      title: "One change to your store: sort each segment",
      tag: "setup",
      show: INPUTS,
      camera: { focus: INPUTS },
      cells: handful(false),
      tags: { s1: "sorted by key", s3: "written last" },
      body: [
        "Your hash index stalls on ranges, so change one rule: keep each segment sorted by key, each key at most once.",
        "This format is called a Sorted String Table, or **SSTable**.",
        "Sorting seems to rule out appending writes in order. Hold that thought: first, what does sorting buy?",
      ],
      callout: { kind: "key", text: "Sorting each segment by key is a small change with large benefits." },
      changed: [{ sign: "~", text: "Every tray's records reorder by key" }],
    }),
    step({
      id: "pointers",
      lesson: "3.2",
      name: "Merge",
      title: "Merging with one pointer per file",
      tag: "solution",
      show: MERGE,
      camera: { focus: MERGE, phoneFocus: ["merger", "out"] },
      links: mergeLinks,
      flows: mergeFlows,
      cells: mergeView(0),
      tags: { merger: "copy the smallest key" },
      whatIf: {
        label: "Step the merge",
        base: "Start",
        options: STEPS.map((k) => {
          const m = mergeAt(k);
          const key = m.out[k - 1];
          const clash = Object.values(m.dropped).some((d) => d.length);
          return {
            id: `step-${k}`,
            label: `${k}: ${key}`,
            note: clash ? `Every front key is ${key}: segment 3's copy goes to the output, the older copies are skipped, and all three pointers move on.` : `The smallest front key is ${key}: it goes to the output and only its file's pointer moves on.`,
            show: MERGE,
            highlight: ["out"],
            links: mergeLinks,
            flows: mergeFlows,
            cells: mergeView(k),
            tags: { merger: clash ? "newest copy wins" : "copy the smallest key" },
            chips: [],
            ours: true as const, // our step-by-step walk through Fig 3-4's merge
          };
        }),
      },
      body: [
        "Read the three files side by side, and copy whichever current key is smallest to the output.",
        "Repeat until every input is used up: step through the first four keys.",
        "Like mergesort, this works even when the files are bigger than memory.",
        "But what if two files hold the same key?",
      ],
      callout: { kind: "key", text: "Merging sorted files needs one pointer per file, never the whole file in memory." },
      changed: [{ sign: "+", text: "A merge reading all three segments" }],
    }),
    step({
      id: "collide",
      lesson: "3.2",
      name: "Same key",
      title: "Three segments hold handful",
      tag: "problem",
      show: MERGE,
      camera: { focus: MERGE, phoneFocus: ["merger", "out"] },
      links: mergeLinks,
      flows: mergeFlows,
      cells: { ...handful(true), out: { n: 3, text: MERGED.slice(0, 3).map(cellText), lit: [2] } },
      tags: { out: "handful 44662" },
      predict: {
        question: "All three segments hold a value for handful. Which one does the merged segment keep?",
        options: [{ id: "newest", label: "Segment 3's, the newest" }, { id: "oldest", label: "Segment 1's, the first" }, { id: "largest", label: "The largest value" }],
        answer: "newest",
        why: "Each segment holds the writes from one period, so the newest segment's value is the latest one. The others are dropped (this assumes adjacent segments are merged).",
        ref: SEC.SSTABLES,
      },
      body: [
        "Segment 3 is newest, so handful keeps 44662 and the older values go.",
        "That works because adjacent segments are merged, so each covers its own stretch of time.",
        "And is the output still sorted?",
      ],
      callout: { kind: "key", text: "On a clash, the newest segment wins." },
      changed: [{ sign: "−", text: "The older handful values" }],
    }),
    step({
      id: "merged",
      lesson: "3.2",
      name: "Merged",
      title: "The merged segment, still sorted",
      tag: "recap",
      show: MERGE,
      highlight: ["out"],
      camera: { focus: MERGE, phoneFocus: ["merger", "out"] },
      cells: { out: { n: 9, text: MERGED.map(cellText) } },
      tags: { out: "9 keys, newest values" },
      chips: [{ id: "keys", label: "Keys in the merged segment (Fig 3-4)", metric: "merged.keys", format: "int" }],
      body: [
        "The output is again sorted, with one value per key, so it is itself an SSTable.",
        "It can be merged again later, the same way.",
        "Sorting pays off a second time when you look a key up.",
      ],
      callout: { kind: "key", text: "Merging sorted files yields a sorted file: compaction keeps the format intact." },
      changed: [{ sign: "+", text: "Nine keys in the output tray" }],
    }),
    step({
      id: "sparse",
      lesson: "3.3",
      name: "Sparse index",
      title: "Find handiwork with a sparse index",
      tag: "solution",
      show: LOOKUP,
      camera: { focus: LOOKUP },
      links: { "r-index": "active", "index-file": "active" },
      flows: [{ link: "r-index", op: "read", rate: "rps" }, { link: "index-file", op: "read", rate: "rps" }],
      cells: { file: { n: 7, text: fileText, lit: [4], head: 4 } },
      tags: { index: "handbag 102134 · handsome 104667" },
      chips: [
        { id: "index", label: "Index entries, sparse (example)", metric: "index.sparse", format: "int" },
        { id: "scan", label: "Records scanned from handbag", metric: "scan.records", format: "int" },
      ],
      whatIf: {
        label: "How much to index",
        base: "One key per block",
        options: [
          {
            id: "full",
            label: "Every key",
            note: "A hash index keeps every key in memory. Sorting means you need only some: here {index.full} entries instead of {index.sparse} (example sizes).",
            chips: [{ id: "index", label: "Index entries, full (example)", metric: "index.full", format: "int", level: "warn" }],
            cells: { file: { n: 7, text: fileText, lit: [4], head: 4, jump: true } },
            ref: SEC.SSTABLES,
          },
          {
            id: "fixed",
            label: "Fixed-size records",
            note: "If every key and value had the same size, binary search on the file would work with no index. Real records vary, so you cannot tell where one ends.",
            show: ["reader", "file"],
            links: {},
            flows: [],
            cells: { file: { n: 7, text: fileText, lit: [3, 4] } },
            tags: { file: "binary search" },
            ref: SEC.SSTABLES,
          },
        ],
      },
      body: [
        "The index holds handbag and handsome but not handiwork, and sorting puts handiwork between them.",
        "So jump to handbag's offset and scan forward until handiwork turns up.",
        "One index key every few kilobytes is enough, because scanning a few kilobytes is very fast.",
      ],
      callout: { kind: "key", text: "A **sparse index** stands in for a full one, because the keys are sorted." },
      changed: [{ sign: "+", text: "A sparse in-memory index" }],
    }),
    step({
      id: "blocks",
      lesson: "3.3",
      name: "Compress blocks",
      title: "Compress the blocks between index keys",
      tag: "insight",
      show: LOOKUP,
      camera: { focus: ["index", "file"] },
      links: { "index-file": "active" },
      flows: [{ link: "index-file", op: "read", rate: "rps" }],
      cells: { file: { n: 7, text: fileText, lit: [0, 1, 2, 3, 4, 5] } },
      tags: { file: "one compressed block", index: "points at block starts" },
      body: [
        "A read scans a run of records anyway, so pack neighbours into a block and compress it before it goes to disk.",
        "Each index entry then marks where a compressed block begins, saving disk space and I/O bandwidth.",
        "But how do you sort writes that arrive in any order?",
      ],
      callout: { kind: "key", text: "Because reads scan whole blocks, the blocks can be compressed for free." },
      changed: [{ sign: "~", text: "Records grouped into a compressed block" }],
    }),
  ],
};

export const sstableBlock: SceneBlock = {
  scene: sstable,
  title: "SSTables: merging and sparse indexes",
  covers: ["3.1", "3.2", "3.3"],
  featured: true,
  metrics: sstableMetrics,
  source: "book",
  sourceNote: CH3_NOTE,
};
