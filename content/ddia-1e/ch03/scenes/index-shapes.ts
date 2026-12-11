// Scene "index-shapes" (S8; DDIA 1e, ch. 3, Other Indexing Structures; lesson.md 6.1-6.4). Secondary
// indexes and what they point at (a heap file, the row itself, or a covered copy), the phone-book
// index that cannot find a first name, the map that needs two dimensions, and fuzzy text search.
import type { Entity, Link, Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH3_NOTE, CH3_RPS, SEC, onScreen, step } from "./step";

// Every number here is ours: small example tables, counted by hand from the picture.
export function indexShapesMetrics(_slider: number): Metrics {
  return {
    rps: CH3_RPS,
    "dup.rows": 2, // two rows share one user_id
    "hops.heap": 1, // index, then one hop to the heap
    "hops.clus": 0, // the row is in the index
    "hops.cov": 0, // a covered query never visits the heap
    "copies.heap": 1,
    "copies.clus": 1,
    "copies.cov": 2, // the heap row and the copy in the index
    "idx.count": 2,
    "phone.surname": 3,
    "phone.first": 1000,
    "map.band": 15,
    "map.rect": 9,
    "edit.distance": 1,
  };
}

const Q = onScreen(-300, 40, 3, 2);
const I = onScreen(-30, -60, 2.4, 2);
const H = onScreen(160, 80, 6.2, 1.2);
const M = onScreen(150, 20, 5.2, 5.2);

const entities: Entity[] = [
  { id: "query", kind: "code", rows: 2, at: Q, label: "Query", priority: 4,
    explain: { line: "A query that looks rows up through an index", why: ["It names a column value, a range or a text pattern.", "The index decides how many hops it takes to answer."], ref: SEC.OTHER } },
  { id: "idx", kind: "table", rows: 3, at: I, label: "secondary index", priority: 4,
    explain: { line: "An index on a column other than the primary key", why: ["A table can have several of these, often vital for joins.", "Its keys repeat, so each holds a list of row ids or has the row id appended."], ref: SEC.OTHER } },
  { id: "heap", kind: "cells", variant: "log", cells: 6, at: H, label: "heap file", priority: 5,
    explain: { line: "Rows kept in no particular order", why: ["Several indexes can point at the one copy of each row.", "Deleted rows leave space that later rows can reuse."], ref: SEC.VALUES } },
  { id: "clus", kind: "table", rows: 3, cols: 3, at: I, label: "clustered index", priority: 4,
    explain: { line: "An index that holds the whole row", why: ["A read ends in the index, with no hop to a heap.", "It costs extra storage and write work."], ref: SEC.VALUES } },
  { id: "cov", kind: "table", rows: 3, cols: 3, at: I, label: "covering index", priority: 4,
    explain: { line: "An index that also stores some columns", why: ["A query needing only those columns is covered by the index alone.", "The copies cost storage and write overhead."], ref: SEC.VALUES } },
  { id: "phone", kind: "table", rows: 4, at: I, label: "(lastname, firstname)", priority: 4,
    explain: { line: "One key made of two fields in order", why: ["Entries sort by last name first, then first name.", "That is how a paper phone book works."], ref: SEC.MULTI } },
  { id: "map", kind: "cells", variant: "log", cells: 25, rows: 5, at: M, label: "restaurant map", priority: 5,
    explain: { line: "Restaurants spread over latitude and longitude", why: ["Each cell stands for one restaurant in our example.", "A query asks for those inside the visible rectangle."], ref: SEC.MULTI } },
  { id: "rtree", kind: "vertex", variant: "tree", at: onScreen(-30, -70, 1.5, 1.5), label: "R-tree", priority: 4,
    explain: { line: "A spatial index over two dimensions", why: ["It groups nearby points into nested rectangles.", "It can return a map rectangle without scanning a whole band."], ref: SEC.MULTI } },
  { id: "auto", kind: "vertex", variant: "tree", at: onScreen(-30, -70, 1.5, 1.5), label: "term automaton", priority: 4,
    explain: { line: "Lucene's in-memory index over word characters", why: ["It is a finite automaton, much like a trie.", "It can be turned into one that matches words within an edit distance."], ref: SEC.FUZZY } },
  { id: "terms", kind: "table", rows: 4, at: onScreen(160, 60, 2.4, 2), label: "term dictionary", priority: 4,
    explain: { line: "The sorted list of every word indexed", why: ["It is much like an SSTable.", "Each word points on to the documents holding it."], ref: SEC.FUZZY } },
];

const links: Link[] = [
  { id: "q-idx", from: "query", to: "idx", ops: ["read"], bend: "direct" },
  { id: "idx-heap", from: "idx", to: "heap", ops: ["read"], bend: "direct" },
  { id: "q-clus", from: "query", to: "clus", ops: ["read"], bend: "direct" },
  { id: "q-cov", from: "query", to: "cov", ops: ["read"], bend: "direct" },
  { id: "cov-heap", from: "cov", to: "heap", ops: ["read"], bend: "direct" },
  { id: "q-phone", from: "query", to: "phone", ops: ["read"], bend: "direct" },
  { id: "q-map", from: "query", to: "map", ops: ["read"], bend: "direct" },
  { id: "rtree-map", from: "rtree", to: "map", ops: ["read"], bend: "direct" },
  { id: "q-auto", from: "query", to: "auto", ops: ["read"], bend: "direct" },
  { id: "auto-terms", from: "auto", to: "terms", ops: ["read"], bend: "direct" },
];

const ROWS = ["r1", "r2", "r3", "r4", "r5", "r6"];
const BAND = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
const RECT = [6, 7, 8, 11, 12, 13, 16, 17, 18];

export const indexShapes: SceneSpec = {
  id: "index-shapes",
  title: "Indexes beyond keys",
  entities,
  links,
  legend: ["read"],
  steps: [
    step({
      id: "secondary",
      lesson: "6.1",
      name: "Secondary index",
      title: "Find rows by something other than the key",
      tag: "setup",
      show: ["idx", "heap"],
      camera: { focus: ["idx", "heap"] },
      links: { "idx-heap": "active" },
      flows: [{ link: "idx-heap", op: "read", rate: "rps" }],
      cells: { heap: { n: 6, text: ROWS, lit: [1, 4] } },
      tags: { idx: "user_id 7: rows r2, r5 (example)" },
      chips: [{ id: "dup", label: "Rows sharing one key (example)", metric: "dup.rows", format: "int" }],
      body: [
        "Your app wants every row for one user, so CREATE INDEX adds a **secondary index** on user_id.",
        "Unlike a **primary key**, its keys are not unique: many rows can share one user_id.",
        "So each key holds a list of row IDs, or the row ID is appended to make each key unique.",
        "But what does an index entry actually point at?",
      ],
      callout: { kind: "key", text: "A secondary index maps a column's values to rows, which makes joins and lookups on that column fast." },
      changed: [{ sign: "+", text: "A secondary index beside the primary one" }],
    }),
    step({
      id: "heap",
      lesson: "6.2",
      name: "Heap file",
      title: "The index points into a heap file",
      tag: "problem",
      show: ["query", "idx", "heap"],
      camera: { focus: ["query", "idx", "heap"] },
      links: { "q-idx": "active", "idx-heap": "active" },
      flows: [{ link: "q-idx", op: "read", rate: "rps" }, { link: "idx-heap", op: "read", rate: "rps" }],
      cells: { heap: { n: 6, text: ROWS, lit: [4], head: 4, jump: true } },
      tags: { idx: "value: a heap location" },
      chips: [
        { id: "hops", label: "Heap hops per read", metric: "hops.heap", format: "int" },
        { id: "copies", label: "Copies of a row's data (example)", metric: "copies.heap", format: "int" },
      ],
      whatIf: {
        label: "Where the row lives",
        base: "Heap file",
        options: [
          {
            id: "clustered",
            label: "Clustered",
            note: "The row sits inside the index, so a read ends there. In InnoDB the primary key is clustered and secondary indexes hold the primary key (as of the 2017 book).",
            show: ["query", "clus"],
            links: { "q-clus": "active" },
            flows: [{ link: "q-clus", op: "read", rate: "rps" }],
            chips: [
              { id: "hops", label: "Heap hops per read", metric: "hops.clus", format: "int" },
              { id: "copies", label: "Copies of a row's data (example)", metric: "copies.clus", format: "int" },
            ],
            ref: SEC.VALUES,
          },
          {
            id: "covering",
            label: "Covering",
            note: "The index stores some columns, so a query that needs only those never visits the heap. The copies cost storage and write work.",
            show: ["query", "cov", "heap"],
            links: { "q-cov": "active", "cov-heap": "idle" },
            flows: [{ link: "q-cov", op: "read", rate: "rps" }],
            cells: { heap: { n: 6, text: ROWS } },
            chips: [
              { id: "hops", label: "Heap hops per read", metric: "hops.cov", format: "int" },
              { id: "copies", label: "Copies of a row's data (example)", metric: "copies.cov", format: "int" },
            ],
            ref: SEC.VALUES,
          },
        ],
      },
      body: [
        "Here the index value is a reference, so a read makes a second hop to the row in a **heap file**.",
        "The heap holds rows in no particular order, so several indexes can share one copy of each row.",
        "The extra hop slows every read; try the Clustered and Covering options.",
      ],
      callout: { kind: "watch", text: "Storing the row in the index speeds reads but adds storage, write overhead and transaction work." },
      changed: [{ sign: "+", text: "A reference from the index into the heap" }],
    }),
    step({
      id: "move",
      lesson: "6.2",
      name: "Row moves",
      title: "A bigger row has to move",
      tag: "problem",
      show: ["idx", "heap"],
      camera: { focus: ["idx", "heap"] },
      links: { "idx-heap": "warn" },
      cells: { heap: { n: 7, text: [...ROWS, "r2"], stale: [1], lit: [6] } },
      flags: [{ at: "idx", text: "Repoint, or leave a pointer", level: "warn" }],
      chips: [{ id: "repoint", label: "Indexes to repoint (example)", metric: "idx.count", format: "int", level: "warn" }],
      body: [
        "An update that keeps the key can overwrite the row in place, if the new row is no larger.",
        "If it grows, the row moves, and every index must be repointed or a forwarding pointer left behind.",
        "So far each index has had one column. What about two?",
      ],
      callout: { kind: "watch", text: "A moved row costs a write in every index that points at it, or an extra hop on later reads." },
      changed: [{ sign: "+", text: "r2 copied to the end of the heap" }],
    }),
    step({
      id: "phone",
      lesson: "6.3",
      name: "Phone book",
      title: "A two-field index has an order",
      tag: "problem",
      show: ["query", "phone"],
      camera: { focus: ["query", "phone"] },
      links: { "q-phone": "active" },
      flows: [{ link: "q-phone", op: "read", rate: "rps" }],
      scan: { phone: { mode: "sweep", match: [0, 2] } },
      tags: { phone: "sorted by last name, then first" },
      chips: [
        { id: "surname", label: "Entries read for one surname (example)", metric: "phone.surname", format: "int" },
        { id: "anna", label: "Entries read for a first name (example)", metric: "phone.first", format: "int", level: "warn" },
      ],
      predict: {
        question: "Does an index on (lastname, firstname) help find everyone named Anna?",
        options: [{ id: "yes", label: "Yes, jump to Anna" }, { id: "no", label: "No, not alone" }, { id: "half", label: "Only for rare names" }],
        answer: "no",
        why: "The entries sort by last name first, so the Annas are scattered through the whole index and a first name alone gets no help.",
        ref: SEC.MULTI,
      },
      body: [
        "A **concatenated index** joins several fields into one key, here (lastname, firstname), in that order.",
        "It finds a surname, or a surname with a first name.",
        "A first name alone gets no help, because the Annas are spread through the whole index.",
        "What about two ranges at once?",
      ],
      callout: { kind: "key", text: "Field order decides which questions a concatenated index can answer." },
      changed: [{ sign: "+", text: "An index keyed on two fields" }],
    }),
    step({
      id: "map",
      lesson: "6.3",
      name: "Map query",
      title: "Your map asks two ranges at once",
      tag: "problem",
      show: ["query", "map"],
      camera: { focus: ["query", "map"] },
      links: { "q-map": "active" },
      flows: [{ link: "q-map", op: "read", rate: "rps" }],
      cells: { map: { n: 25, lit: BAND } },
      tags: { map: "latitude band" },
      chips: [{ id: "read", label: "Restaurants checked (example)", metric: "map.band", format: "int", level: "warn" }],
      whatIf: {
        label: "The map's index",
        base: "Latitude only",
        options: [
          {
            id: "rtree",
            label: "R-tree",
            note: "A specialised spatial index, such as the R-trees PostGIS uses, returns only the rectangle. Another option turns each point into one number with a space-filling curve, then uses a normal B-tree.",
            show: ["query", "rtree", "map"],
            links: { "rtree-map": "active", "q-map": "idle" },
            flows: [{ link: "rtree-map", op: "read", rate: "rps" }],
            cells: { map: { n: 25, lit: RECT } },
            tags: { map: "rectangle only" },
            chips: [{ id: "read", label: "Restaurants checked (example)", metric: "map.rect", format: "int" }],
            ref: SEC.MULTI,
          },
        ],
      },
      body: [
        "Your app's map shows restaurants inside a rectangle: a range of latitude and a range of longitude together.",
        "A one-column index returns a whole latitude band, and the database filters out the rest.",
        "A **multi-dimensional index** finds just the rectangle; try the R-tree option.",
        "The same idea finds products by colour, or weather by date and temperature.",
      ],
      callout: { kind: "key", text: "One-dimensional indexes cannot answer two ranges at once, so geospatial data needs a spatial index." },
      changed: [{ sign: "+", text: "A band of restaurants read, wider than the rectangle" }],
    }),
    step({
      id: "fuzzy",
      lesson: "6.4",
      name: "Fuzzy search",
      title: "Your search box meets a typo",
      tag: "insight",
      show: ["query", "auto", "terms"],
      camera: { focus: ["query", "auto", "terms"] },
      links: { "q-auto": "active", "auto-terms": "active" },
      flows: [{ link: "q-auto", op: "read", rate: "rps" }, { link: "auto-terms", op: "read", rate: "rps" }],
      scan: { terms: { mode: "sweep", match: [1, 3] } },
      tags: { query: "within 1 edit of a word (example)" },
      chips: [{ id: "edit", label: "Edit distance (example)", metric: "edit.distance", format: "int" }],
      body: [
        "A user misspells a word, and exact keys or key ranges cannot find it.",
        "Full-text engines also expand synonyms, ignore grammatical variants and find words near each other.",
        "Lucene can find words within an **edit distance**: distance 1 means one letter added, removed or replaced.",
        "It keeps its in-memory index as a finite state automaton built from the letters, much like a trie.",
      ],
      callout: { kind: "key", text: "Fuzzy search needs an index built for similarity, not just for equal keys." },
      changed: [{ sign: "+", text: "A term index that matches near words" }],
    }),
  ],
};

export const indexShapesBlock: SceneBlock = {
  scene: indexShapes,
  title: "Indexes beyond keys",
  covers: ["6.1", "6.2", "6.3", "6.4"],
  metrics: indexShapesMetrics,
  source: "book",
  sourceNote: CH3_NOTE,
};
