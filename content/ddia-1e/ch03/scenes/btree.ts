// Scene "btree" (S5; DDIA 1e, ch. 3, B-Trees and B-tree optimizations; lesson.md 4.1-4.3, 4.5). A tree
// of fixed-size pages: the lookup of user_id 251 (Fig 3-6), the split that adds 334 (Fig 3-7), how a
// high branching factor keeps the tree shallow, and sibling pointers for range scans.
import type { Entity, Link, Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH3_NOTE, CH3_RPS, SEC, onScreen, step } from "./step";

export const PAGE_BYTES = 4096; // the traditional page size
export const LEVELS = 4; // the book's four levels for 256 TB

// The book: four levels of 4 KB pages with branching factor 500 hold up to 256 TB. It gives no working;
// b^4 leaf pages of 4 KB reproduces it, so "levels" counts steps of fan-out. Reading one page per
// level below a root kept in memory is our convention, used for every page count in this chapter.
export function btreeMetrics(branching: number): Metrics {
  return {
    rps: CH3_RPS,
    branching,
    levels: LEVELS,
    "leaf.pages": branching ** LEVELS,
    "cap.tb": (branching ** LEVELS * PAGE_BYTES) / 1e12,
    "lookup.pages": 3, // Fig 3-6: root, interior page, leaf
    "lookup.disk": 2, // ours: the root stays cached
  };
}

const page = (id: string, X: number, Y: number, label: string, line: string, why: string, n = 5): Entity => ({
  id, kind: "cells", variant: "page", cells: n, at: onScreen(X, Y, n + 0.2, 1.2), label, priority: 4,
  explain: { line, why: [why], ref: SEC.BTREES },
});

const entities: Entity[] = [
  page("root", 0, -150, "root page", "The page every lookup starts from", "Its keys mark where each child's range of keys begins and ends."),
  page("intA", -150, -20, "page: 100 to 200", "An interior page for keys from 100 to 200", "Its own keys split that range further."),
  page("intB", 150, -20, "page: 200 to 300", "An interior page for keys from 200 to 300", "The lookup for 251 continues here."),
  page("leafL", -20, 150, "leaf: 230 to 250", "A leaf page just before 251's leaf", "Leaves hold the keys themselves, with values or references to them."),
  page("leaf", 180, 150, "leaf: 250 to 270", "The leaf page that holds key 251", "Its value sits inline or behind a reference."),
  page("leafR", 380, 150, "leaf: 270 to 290", "A leaf page just after 251's leaf", "Leaves with sibling pointers can be scanned in key order."),
  { ...page("p2", -60, -60, "parent page", "Fig 3-7's parent page, with room for one more key", "It points at the leaf that covers 333 to 345.", 4) },
  page("l2", -200, 90, "leaf: 333 to 345", "A full leaf page", "Adding 334 here means splitting it in two."),
  page("l2b", 120, 90, "new leaf", "The second half of the split leaf", "The parent gains a key, 337, that points at it."),
];
entities.find((e) => e.id === "root")!.explain!.why.push("A real root typically has several hundred children; this one has six.");

const links: Link[] = [
  { id: "root-intA", from: "root", to: "intA", ops: ["read"], bend: "direct" },
  { id: "root-intB", from: "root", to: "intB", ops: ["read"], bend: "direct" },
  { id: "intB-leafL", from: "intB", to: "leafL", ops: ["read"], bend: "direct" },
  { id: "intB-leaf", from: "intB", to: "leaf", ops: ["read"], bend: "direct" },
  { id: "intB-leafR", from: "intB", to: "leafR", ops: ["read"], bend: "direct" },
  { id: "leafL-leaf", from: "leafL", to: "leaf", ops: ["read"], bend: "direct" },
  { id: "leaf-leafR", from: "leaf", to: "leafR", ops: ["read"], bend: "direct" },
  { id: "p2-l2", from: "p2", to: "l2", ops: ["write"], bend: "direct" },
  { id: "p2-l2b", from: "p2", to: "l2b", ops: ["write"], bend: "direct" },
];

const ROOT = ["100", "200", "300", "400", "500"];
const INT_A = ["111", "135", "152", "169", "190"];
const INT_B = ["210", "230", "250", "270", "290"];
const LEAF = ["250", "251", "252", "253", "254"];
const TREE = ["root", "intA", "intB", "leaf"];
const SPLIT = ["p2", "l2", "l2b"];
const pipes = { "root-intA": "idle", "root-intB": "idle", "intB-leaf": "idle" } as const;
const pages = { root: { text: ROOT }, intA: { text: INT_A }, intB: { text: INT_B }, leaf: { text: LEAF } };

export const btree: SceneSpec = {
  id: "btree",
  title: "B-trees: a tree of pages",
  entities,
  links,
  legend: ["read", "write"],
  steps: [
    step({
      id: "pages",
      lesson: "4.1",
      name: "Pages",
      title: "The other way to sort: fixed-size pages",
      tag: "setup",
      show: TREE,
      camera: { focus: TREE, phoneFocus: ["root", "intB", "leaf"], phoneShow: ["root", "intB", "leaf"] },
      links: pipes,
      cells: pages,
      tags: { root: "4 KB page" },
      body: [
        "Most databases you will use index with a **B-tree**, which also keeps keys sorted.",
        "Instead of large segment files, it uses fixed-size **pages**, traditionally 4 KB, read or written one at a time.",
        "Each page has an address, so a page can point at another, like a pointer on disk.",
        "How does a lookup find its way down?",
      ],
      callout: { kind: "key", text: "B-trees mirror the hardware: disks are laid out in fixed-size blocks too." },
      changed: [{ sign: "+", text: "A root, two interior pages and a leaf" }],
    }),
    step({
      id: "lookup",
      lesson: "4.2",
      name: "Look up 251",
      title: "Looking up user_id 251",
      tag: "solution",
      show: TREE,
      camera: { focus: TREE },
      links: { "root-intA": "idle", "root-intB": "active", "intB-leaf": "active" },
      flows: [{ link: "root-intB", op: "read", rate: "rps" }, { link: "intB-leaf", op: "read", rate: "rps" }],
      cells: { root: { text: ROOT, lit: [1, 2] }, intA: { text: INT_A }, intB: { text: INT_B, lit: [2, 3] }, leaf: { text: LEAF, lit: [1], head: 1, jump: true } },
      chips: [
        { id: "pages", label: "Pages touched (Fig 3-6)", metric: "lookup.pages", format: "int" },
        { id: "disk", label: "Disk reads, root cached (our convention)", metric: "lookup.disk", format: "int" },
      ],
      body: [
        "Start at the root: 251 lies between 200 and 300, so follow that reference.",
        "That page splits 200 to 300 finer, and 251 lies between 250 and 270.",
        "One more hop reaches the leaf holding 251, or a reference to where its value lives.",
        "What happens when 251's value changes?",
      ],
      callout: { kind: "key", text: "A lookup reads one page per level, narrowing the key range at each step." },
      changed: [{ sign: "+", text: "A lookup from root to leaf" }],
    }),
    step({
      id: "update",
      lesson: "4.3",
      name: "Update",
      title: "Updating 251 overwrites its page",
      tag: "insight",
      show: TREE,
      camera: { focus: TREE, phoneFocus: ["intB", "leaf"], phoneShow: ["intB", "leaf"] },
      links: { ...pipes, "intB-leaf": "active" },
      flows: [{ link: "intB-leaf", op: "read", rate: "rps" }],
      cells: { ...pages, leaf: { text: LEAF, lit: [1] } },
      tags: { leaf: "rewritten in place" },
      body: [
        "To update 251, find its leaf, change the value and write the whole page back to the same place.",
        "Nothing that points at this page has to change.",
        "Adding a new key is harder when its page is full.",
      ],
      callout: { kind: "key", text: "A B-tree overwrites pages in place: the opposite of a log-structured engine, which only appends." },
      changed: [{ sign: "~", text: "The leaf highlighted, its parents untouched" }],
    }),
    step({
      id: "full",
      lesson: "4.3",
      name: "Insert 334",
      title: "Inserting 334 into a full leaf",
      tag: "problem",
      show: ["p2", "l2"],
      camera: { focus: ["p2", "l2"] },
      links: { "p2-l2": "active" },
      flows: [{ link: "p2-l2", op: "write", rate: "rps" }],
      cells: { p2: { n: 3, text: ["310", "333", "345"], lit: [1] }, l2: { text: ["333", "335", "337", "340", "342"], lit: [0, 1] } },
      flags: [{ at: "l2", text: "Full: no room for 334", level: "warn" }],
      body: [
        "A new key goes in the page whose range covers it, so 334 belongs between 333 and 335.",
        "But that leaf has no free space left.",
        "So what gives?",
      ],
      callout: { kind: "watch", text: "A full page cannot take another key without changing the tree's shape." },
      changed: [{ sign: "+", text: "A different part of the tree (Fig 3-7)" }],
    }),
    step({
      id: "split",
      lesson: "4.3",
      name: "Split",
      title: "The page splits in two",
      tag: "solution",
      show: SPLIT,
      highlight: ["l2b"],
      camera: { focus: SPLIT },
      links: { "p2-l2": "active", "p2-l2b": "active" },
      flows: [{ link: "p2-l2", op: "write", rate: "rps" }, { link: "p2-l2b", op: "write", rate: "rps" }],
      cells: { p2: { n: 4, text: ["310", "333", "337", "345"], lit: [2] }, l2: { n: 3, text: ["333", "334", "335"], lit: [1] }, l2b: { n: 3, text: ["337", "340", "342"] } },
      whatIf: {
        label: "Insert",
        base: "334: split",
        options: [
          {
            id: "next",
            label: "Then 341",
            note: "341 falls between 337 and 345, so the parent sends it to the new leaf, which has room: no split this time.",
            show: SPLIT,
            highlight: ["l2b"],
            links: { "p2-l2b": "active" },
            flows: [{ link: "p2-l2b", op: "write", rate: "rps" }],
            cells: { p2: { n: 4, text: ["310", "333", "337", "345"], lit: [2] }, l2: { n: 3, text: ["333", "334", "335"] }, l2b: { n: 4, text: ["337", "340", "341", "342"], lit: [2] } },
            tags: {},
            chips: [],
            ours: true,
          },
          {
            id: "crash",
            label: "Crash mid-split",
            note: "Both halves were written, but the crash came before the parent gained 337: nothing points at the new leaf, an orphan page. This is why B-trees keep a write-ahead log.",
            show: SPLIT,
            highlight: ["l2b"],
            links: { "p2-l2": "active", "p2-l2b": "cut" },
            flows: [],
            cells: { p2: { n: 3, text: ["310", "333", "345"] }, l2: { n: 3, text: ["333", "334", "335"] }, l2b: { n: 3, text: ["337", "340", "342"] } },
            flags: [{ at: "l2b", text: "Orphan: no parent points here", level: "bad" }],
            tags: {},
            chips: [],
            ref: SEC.RELIABLE,
          },
        ],
      },
      body: [
        "The full page splits into two half-full pages, and 334 goes into the first.",
        "The parent gains the new boundary 337, so it can tell the two halves apart.",
        "How deep does the tree grow as keys keep arriving?",
      ],
      callout: { kind: "key", text: "Splits are the only change to a B-tree's shape, and they keep every leaf at the same depth." },
      changed: [{ sign: "+", text: "A second leaf beside the first" }],
    }),
    step({
      id: "shallow",
      lesson: "4.3",
      name: "Shallow",
      title: "Many children per page keep the tree shallow",
      tag: "insight",
      show: TREE,
      camera: { focus: TREE, phoneFocus: ["root", "intB", "leaf"], phoneShow: ["root", "intB", "leaf"] },
      links: pipes,
      cells: pages,
      tags: { root: "{branching} children per page" },
      control: { id: "branching", label: "Branching factor", min: 6, max: 500, scale: "log", input: "branching", unit: "children per page" },
      chips: [
        { id: "levels", label: "Levels", metric: "levels", format: "int" },
        { id: "leaves", label: "Leaf pages", metric: "leaf.pages", format: "int" },
        { id: "tb", label: "Capacity, TB", metric: "cap.tb", format: "int" },
      ],
      predict: {
        question: "With 4 KB pages and a branching factor of 500, how many levels does a tree need to hold 256 TB?",
        options: [{ id: "four", label: "Four" }, { id: "ten", label: "About ten" }, { id: "forty", label: "About forty" }],
        answer: "four",
        why: "The book says four levels of 4 KB pages at branching factor 500 hold up to 256 TB. 500 to the fourth power, times 4 KB, gives that figure; counting it as {levels} levels of fan-out below a cached root is our convention.",
        ref: SEC.BTREES,
      },
      body: [
        "The branching factor is six here, but typically several hundred in practice.",
        "A tree of n keys is only about log n deep, so most databases fit in three or four levels.",
        "Drag the slider to watch capacity climb as the branching factor grows.",
      ],
      callout: { kind: "key", text: "Hundreds of children per page keep even huge trees a few levels deep." },
      changed: [{ sign: "+", text: "The branching factor slider" }],
    }),
    step({
      id: "siblings",
      lesson: "4.5",
      name: "Range scan",
      title: "Sibling pointers for range scans",
      tag: "solution",
      show: ["intB", "leafL", "leaf", "leafR"],
      camera: { focus: ["intB", "leafL", "leaf", "leafR"], phoneFocus: ["leaf", "leafR"], phoneShow: ["leafL", "leaf", "leafR"] },
      links: { "intB-leafL": "idle", "intB-leaf": "idle", "intB-leafR": "idle", "leafL-leaf": "active", "leaf-leafR": "active" },
      flows: [{ link: "leafL-leaf", op: "read", rate: "rps" }, { link: "leaf-leafR", op: "read", rate: "rps" }],
      cells: { intB: { text: INT_B }, leafL: { lit: [0, 1, 2, 3, 4] }, leaf: { text: LEAF, lit: [0, 1, 2, 3, 4] }, leafR: { lit: [0, 1, 2, 3, 4] } },
      whatIf: {
        label: "B-tree optimisations",
        base: "Sibling pointers",
        options: [
          {
            id: "short",
            label: "Shorter interior keys",
            note: "Interior pages only need enough of each key to separate ranges. Shorter keys pack more per page, so the branching factor rises and the tree can lose a level.",
            cells: { intB: { text: ["21", "23", "25", "27", "29"], lit: [0, 1, 2, 3, 4] } },
            tags: { intB: "abbreviated keys" },
            ref: SEC.BOPT,
          },
          {
            id: "scattered",
            label: "Leaves scattered on disk",
            note: "Pages can sit anywhere on disk. If neighbouring leaves are far apart, a long range scan needs a disk seek for each page; keeping leaves in order is hard as the tree grows.",
            links: { "leafL-leaf": "warn", "leaf-leafR": "warn" },
            flags: [{ at: "leafR", text: "A seek per page", level: "warn" }],
            ref: SEC.BOPT,
          },
        ],
      },
      body: [
        "Each leaf can point at its left and right neighbours.",
        "A range scan then walks along the leaves in key order without climbing back to the parents.",
        "The options show two more refinements: shorter interior keys, and where leaves sit on disk.",
      ],
      callout: { kind: "key", text: "Each B-tree refinement targets one cost of reading or writing pages." },
      changed: [{ sign: "+", text: "Pointers between neighbouring leaves" }],
    }),
  ],
};

export const btreeBlock: SceneBlock = {
  scene: btree,
  title: "B-trees: lookups, splits and depth",
  covers: ["4.1", "4.2", "4.3", "4.5"],
  featured: true,
  metrics: btreeMetrics,
  slider: 500,
  base: 6,
  source: "book",
  sourceNote: CH3_NOTE,
};
