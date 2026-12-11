// Scene "column-store" (S11; DDIA 1e, ch. 3, Column-Oriented Storage, Column Compression, Sort Order in
// Column Storage and Writing to Column-Oriented Storage; lesson.md 8.1-8.5). The Fig 3-10 rows stored
// by column, bitmap and run-length encoding (Fig 3-11), sorting whole rows, and an in-memory write buffer.
import type { Entity, Link, Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH3_NOTE, CH3_RPS, SEC, onScreen, step } from "./step";

// Fig 3-10 and 3-11 supply the sample values and the bitmap counts; sizes, runs for insertion order and
// every other count are ours (a million rows of 100 columns at 8 bytes each, for instance).
export function columnStoreMetrics(_slider: number): Metrics {
  return {
    rps: CH3_RPS,
    "row.mb": 800,
    "col.mb": 24,
    "comp.mb": 6,
    "bitmaps.count": 6, // Fig 3-11: 29, 30, 31, 68, 69 and 74
    "runs.date.sorted": 2,
    "runs.date.insert": 7,
    "runs.prod.sorted": 3,
    "runs.prod.insert": 7,
    "scan.sorted": 4,
    "scan.insert": 8,
    "l1.plain": 100,
    "l1.comp": 800,
    "files.inplace": 100,
    "files.buffered": 0,
  };
}

// A column file is drawn as a 4 by 2 grid of its 8 values, read along the top row, then the bottom.
const col = (k: number): [number, number] => onScreen(0, -110 + 120 * k, 4.2, 2.2);
const Q = onScreen(-260, 10, 3, 2);

const entities: Entity[] = [
  { id: "query", kind: "code", rows: 3, at: Q, label: "Query", priority: 4,
    explain: { line: "An analytic query that needs a few columns", why: ["It sums, counts or averages over millions of rows.", "It names only four or five columns of a table with over a hundred."], ref: SEC.COLUMNS } },
  { id: "rowst", kind: "cells", variant: "log", cells: 8, rows: 2, at: col(1), label: "row layout", priority: 5,
    explain: { line: "Each row's values stored together", why: ["Most OLTP databases store rows this way.", "A query must load every matching row, with all its columns, and parse it."], ref: SEC.COLUMNS } },
  { id: "cdate", kind: "cells", variant: "log", cells: 8, rows: 2, at: col(0), label: "date_key", priority: 5,
    explain: { line: "One file holding every date_key value", why: ["Values sit in row order, so the 23rd entry belongs to the 23rd row.", "A query reads this file without touching other columns."], ref: SEC.COLUMNS } },
  { id: "cprod", kind: "cells", variant: "log", cells: 8, rows: 2, at: col(1), label: "product_sk", priority: 5,
    explain: { line: "One file holding every product_sk value", why: ["It has few distinct values, so it compresses well.", "Its entries line up with the other files by position."], ref: SEC.COLUMNS } },
  { id: "cqty", kind: "cells", variant: "log", cells: 8, rows: 2, at: col(2), label: "quantity", priority: 5,
    explain: { line: "One file holding every quantity value", why: ["A query that needs quantities reads this file and skips the rest."], ref: SEC.COLUMNS } },
  { id: "bm31", kind: "cells", variant: "bits", cells: 18, at: onScreen(0, -70, 18.2, 1.2), label: "bitmap: 31", priority: 5,
    explain: { line: "One bit per row: is product_sk 31?", why: ["With few distinct values, each gets its own bitmap.", "A mostly zero bitmap shrinks with run-length encoding."], ref: SEC.COMPRESSION } },
  { id: "bm69", kind: "cells", variant: "bits", cells: 18, at: onScreen(0, -70, 18.2, 1.2), label: "bitmap: 69", priority: 5,
    explain: { line: "One bit per row: is product_sk 69?", why: ["Its runs of zeros and ones are stored as counts.", "That is far smaller than one bit per row when sparse."], ref: SEC.COMPRESSION } },
  { id: "bmP", kind: "cells", variant: "bits", cells: 8, at: onScreen(0, -210, 8.2, 1.2), label: "product_sk = 31", priority: 4,
    explain: { line: "The bitmap for one product", why: ["Bit k is the same row k in every column's bitmap.", "A query loads only the bitmaps it needs."], ref: SEC.COMPRESSION } },
  { id: "bmS", kind: "cells", variant: "bits", cells: 8, at: onScreen(0, -40, 8.2, 1.2), label: "store_sk = 3", priority: 4,
    explain: { line: "The bitmap for one store", why: ["It lines up with the product bitmap row for row.", "Bitwise operators combine the two directly."], ref: SEC.COMPRESSION } },
  { id: "bmR", kind: "cells", variant: "bits", cells: 8, at: onScreen(0, 130, 8.2, 1.2), label: "result", priority: 4,
    explain: { line: "Rows where both conditions hold", why: ["A bitwise AND of the two bitmaps finds them.", "No row is parsed to decide."], ref: SEC.COMPRESSION } },
  { id: "chunk", kind: "cells", variant: "bits", cells: 8, rows: 2, tone: "memory", at: onScreen(200, 10, 4.2, 2.2), label: "chunk in L1 cache", priority: 4,
    explain: { line: "A compressed chunk small enough for the CPU cache", why: ["Compression fits more rows into it.", "Operators like AND and OR work on it directly."], ref: SEC.COMPRESSION } },
  { id: "cpu", kind: "app_server", variant: "worker", at: onScreen(390, 10, 2, 2), label: "tight loop", priority: 4,
    explain: { line: "A loop with no function calls inside", why: ["It runs over a whole chunk at once.", "It can use SIMD instructions."], ref: SEC.COMPRESSION } },
  { id: "mem", kind: "cells", variant: "log", cells: 4, tone: "memory", at: onScreen(-200, -110, 4.2, 1.2), label: "in-memory writes", priority: 4,
    explain: { line: "A sorted store holding recent writes", why: ["Row-oriented or column-oriented, either works.", "It absorbs inserts, updates and deletes at once."], ref: SEC.WRITING } },
];

const links: Link[] = [
  { id: "q-row", from: "query", to: "rowst", ops: ["read"], bend: "direct" },
  { id: "q-cdate", from: "query", to: "cdate", ops: ["read"], bend: "direct" },
  { id: "q-cprod", from: "query", to: "cprod", ops: ["read"], bend: "direct" },
  { id: "q-cqty", from: "query", to: "cqty", ops: ["read"], bend: "direct" },
  { id: "p-r", from: "bmP", to: "bmR", ops: ["read"], bend: "direct" },
  { id: "s-r", from: "bmS", to: "bmR", ops: ["read"], bend: "direct" },
  { id: "cprod-chunk", from: "cprod", to: "chunk", ops: ["read"], bend: "direct" },
  { id: "chunk-cpu", from: "chunk", to: "cpu", ops: ["read"], bend: "direct" },
  { id: "q-mem", from: "query", to: "mem", ops: ["read"], bend: "direct" },
  { id: "mem-cprod", from: "mem", to: "cprod", ops: ["write"], bend: "direct" },
];

const PROD = ["69", "69", "69", "74", "31", "31", "31", "31"];
const DATE = ["140102", "140102", "140102", "140102", "140103", "140103", "140103", "140103"];
const QTY = ["1", "3", "1", "5", "1", "3", "1", "1"];
// Fig 3-11's 18-row product_sk column: 31 sits in rows 6-9 and 13-15 (runs 5,4,3,3), 69 in rows 1-4, 17 and 18.
const BM31 = [5, 6, 7, 8, 12, 13, 14];
const BM69 = [0, 1, 2, 3, 16, 17];
const COLS = ["query", "cdate", "cprod", "cqty"];
// Fig 3-10's eight rows (rows 1 to 8): product_sk = 31 and store_sk = 3 as aligned bit strips, and
// what AND and OR make of them, written bit by bit so each column of bits is one row.
const P31 = [4, 5, 6, 7], S3 = [3, 5, 6];
const bitsOf = (ones: number[]) => Array.from({ length: 8 }, (_, i) => (ones.includes(i) ? "1" : "0"));
const strip = (ones: number[]) => ({ n: 8, lit: ones, text: bitsOf(ones) });
export const AND = P31.filter((i) => S3.includes(i));
export const OR = [...new Set([...P31, ...S3])].sort((a, b) => a - b);

export const columnStore: SceneSpec = {
  id: "column-store",
  title: "Storing by column",
  entities,
  links,
  legend: ["read", "write"],
  steps: [
    step({
      id: "rows",
      lesson: "8.1",
      name: "Row layout",
      title: "A narrow query reads wide rows",
      tag: "problem",
      show: ["query", "rowst"],
      camera: { focus: ["query", "rowst"] },
      links: { "q-row": "active" },
      flows: [{ link: "q-row", op: "read", rate: "rps" }],
      cells: { rowst: { n: 8, text: ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"], lit: [0, 1, 2, 3, 4, 5, 6, 7], head: 7 } },
      tags: { rowst: "100+ columns in each row", query: "uses 3 columns" },
      chips: [{ id: "mb", label: "MB read for the query (example)", metric: "row.mb", format: "int", level: "warn" }],
      body: [
        "Your analysts run the book's weekday sales by category over a fact table with a hundred or more columns.",
        "The query needs only date_key, product_sk and quantity.",
        "A row-oriented engine still loads every matching row, parses all of it and then filters.",
        "What if each column lived on its own?",
      ],
      callout: { kind: "watch", text: "Indexes on date_key or product_sk do not help much when each matching row is still read whole." },
      changed: [{ sign: "+", text: "A query reading entire rows" }],
    }),
    step({
      id: "cols",
      lesson: "8.1",
      name: "Store by column",
      title: "One file per column",
      tag: "solution",
      show: COLS,
      camera: { focus: COLS, phoneFocus: ["cprod", "cqty"] },
      links: { "q-cdate": "active", "q-cprod": "active", "q-cqty": "active" },
      flows: [{ link: "q-cdate", op: "read", rate: "rps" }, { link: "q-cprod", op: "read", rate: "rps" }, { link: "q-cqty", op: "read", rate: "rps" }],
      cells: { cdate: { n: 8, text: DATE, lit: [0, 1, 2, 3, 4, 5, 6, 7] }, cprod: { n: 8, text: PROD, lit: [0, 1, 2, 3, 4, 5, 6, 7] }, cqty: { n: 8, text: QTY, lit: [0, 1, 2, 3, 4, 5, 6, 7] } },
      tags: { cprod: "Fig 3-10 values" },
      chips: [{ id: "mb", label: "MB read for the query (example)", metric: "col.mb", format: "int" }],
      whatIf: {
        label: "Layout",
        base: "Column layout",
        options: [
          {
            id: "row",
            label: "Row layout",
            note: "Every row is read whole, with all of its hundred or more columns, though the query uses three.",
            show: ["query", "rowst"],
            links: { "q-row": "active" },
            flows: [{ link: "q-row", op: "read", rate: "rps" }],
            cells: { rowst: { n: 8, text: ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"], lit: [0, 1, 2, 3, 4, 5, 6, 7] } },
            chips: [{ id: "mb", label: "MB read for the query (example)", metric: "row.mb", format: "int", level: "warn" }],
            ref: SEC.COLUMNS,
          },
        ],
      },
      body: [
        "Column-oriented storage keeps each column's values together, in one file per column.",
        "Every file holds rows in the same order, so the 23rd entry of each file makes the 23rd row.",
        "Cassandra and HBase column families are mostly row-oriented, despite the name.",
        "Columns full of repeated values also invite compression.",
      ],
      callout: { kind: "key", text: "The query reads three files and parses only those; the other columns stay on disk." },
      changed: [{ sign: "~", text: "Rows split into one file per column" }],
    }),
    step({
      id: "bitmaps",
      lesson: "8.2",
      name: "Bitmaps",
      title: "Few distinct values, then runs",
      tag: "insight",
      show: ["bm31", "bm69"],
      camera: { focus: ["bm31"] },
      // One bitmap per pane, each a single strip in row order, so its runs read left to right.
      panes: [
        { label: "product 31", show: ["bm31"], links: {}, flows: [], util: {}, cells: { bm31: { n: 18, lit: BM31 } }, tags: { bm31: "runs 5,4,3,3" } },
        { label: "product 69", show: ["bm69"], links: {}, flows: [], util: {}, cells: { bm69: { n: 18, lit: BM69 } }, tags: { bm69: "runs 0,4,12,2" } },
      ],
      chips: [{ id: "bitmaps", label: "Bitmaps for the column (Fig 3-11)", metric: "bitmaps.count", format: "int" }],
      body: [
        "**Bitmap encoding** makes one bitmap per distinct value, with a 1 for each row holding it.",
        "A retailer may have billions of sales but only 100,000 distinct products, so most bitmaps are mostly zeros.",
        "**Run-length encoding** stores each as alternating counts of zeros and ones; compare the product 31 and product 69 views.",
        "Can a query use the bitmaps directly?",
      ],
      callout: { kind: "key", text: "Fewer bytes read from disk is the payoff; the book mentions many other compression schemes too." },
      changed: [{ sign: "+", text: "A bitmap for each product value" }],
    }),
    step({
      id: "ops",
      lesson: "8.2",
      name: "Bit operations",
      title: "Queries become bitwise AND and OR",
      tag: "solution",
      show: ["bmP", "bmS", "bmR"],
      camera: { focus: ["bmP", "bmS", "bmR"] },
      links: { "p-r": "active", "s-r": "active" },
      flows: [{ link: "p-r", op: "read", rate: "rps" }, { link: "s-r", op: "read", rate: "rps" }],
      cells: { bmP: strip(P31), bmS: strip(S3), bmR: strip(AND) },
      tags: { bmR: "AND: rows 6 and 7 of Fig 3-10" },
      whatIf: {
        label: "Operator",
        base: "AND",
        options: [{
          id: "or",
          label: "OR",
          note: "OR keeps a row where either bit is 1: rows 4 to 8, every sale of product 31 plus store 3's.",
          show: ["bmP", "bmS", "bmR"],
          highlight: ["bmR"],
          links: { "p-r": "active", "s-r": "active" },
          flows: [{ link: "p-r", op: "read", rate: "rps" }, { link: "s-r", op: "read", rate: "rps" }],
          cells: { bmP: strip(P31), bmS: strip(S3), bmR: strip(OR) },
          tags: { bmR: "OR: rows 4 to 8" },
          chips: [],
          ref: SEC.COMPRESSION,
        }],
      },
      body: [
        "WHERE product_sk IN (30, 68, 69) loads three bitmaps and ORs them.",
        "Product 31 sold in store 3 loads those two bitmaps and ANDs them, bit by bit.",
        "That works because bit k is the same row k in every column's bitmap.",
        "But the disk is not the only bottleneck.",
      ],
      callout: { kind: "key", text: "Filtering is a bitwise operation over compressed columns, with no row parsed." },
      changed: [{ sign: "+", text: "Two bitmaps combined into one result" }],
    }),
    step({
      id: "vector",
      lesson: "8.3",
      name: "Vectorised",
      title: "Keeping the CPU fed",
      tag: "insight",
      show: ["cprod", "chunk", "cpu"],
      camera: { focus: ["cprod", "chunk", "cpu"], phoneFocus: ["chunk", "cpu"] },
      links: { "cprod-chunk": "active", "chunk-cpu": "active" },
      flows: [{ link: "cprod-chunk", op: "read", rate: "rps" }, { link: "chunk-cpu", op: "read", rate: "rps" }],
      cells: { cprod: { n: 8, text: PROD }, chunk: { n: 8, lit: [0, 1, 2, 3, 4, 5, 6, 7] } },
      tags: { cpu: "no function calls" },
      chips: [
        { id: "plain", label: "Rows per cache chunk, plain (example)", metric: "l1.plain", format: "int" },
        { id: "comp", label: "Rows per cache chunk, compressed (example)", metric: "l1.comp", format: "int" },
      ],
      body: [
        "Besides disk bandwidth, analytic engines care about bandwidth from memory into the CPU cache.",
        "A columnar layout lets a tight loop with no function calls run over a chunk that fits in the L1 cache.",
        "Compression fits more rows into that chunk, and AND and OR can work on it directly.",
        "What order should the rows be in?",
      ],
      callout: { kind: "key", text: "Vectorised processing makes full use of the CPU as well as of the disk." },
      changed: [{ sign: "+", text: "A compressed chunk feeding a tight loop" }],
    }),
    step({
      id: "sort",
      lesson: "8.4",
      name: "Sort order",
      title: "Choosing an order for the rows",
      tag: "insight",
      show: ["cdate", "cprod", "cqty"],
      camera: { focus: ["cdate", "cprod", "cqty"], phoneFocus: ["cdate", "cprod"] },
      cells: {
        cdate: { n: 8, text: DATE, lit: [0, 1, 2, 3] },
        cprod: { n: 8, text: PROD },
        cqty: { n: 8, text: QTY },
      },
      tags: { cdate: "first key: 2 long runs", cprod: "second key: shorter runs", cqty: "later columns: jumbled" },
      chips: [
        { id: "date", label: "Runs in date_key", metric: "runs.date.sorted", format: "int" },
        { id: "scan", label: "Rows scanned for one day (example)", metric: "scan.sorted", format: "int" },
      ],
      predict: {
        question: "Could you sort each column separately to get the best compression?",
        options: [{ id: "yes", label: "Yes, every column" }, { id: "no", label: "No, rows would break" }, { id: "some", label: "Only numeric columns" }],
        answer: "no",
        why: "Sorting columns independently would lose which values belong to the same row, so the data is sorted a whole row at a time.",
        ref: SEC.SORT,
      },
      whatIf: {
        label: "Row order",
        base: "Sorted by date_key",
        options: [
          {
            id: "insert",
            label: "Insertion order",
            note: "Rows stay in the order they arrived: the simplest choice, since an insert is an append to each file, but dates are scattered and runs are short.",
            cells: {
              cdate: { n: 8, text: ["140103", "140102", "140103", "140102", "140102", "140103", "140102", "140103"], lit: [0, 1, 2, 3, 4, 5, 6, 7] },
              cprod: { n: 8, text: ["31", "69", "31", "69", "69", "31", "74", "31"] },
              cqty: { n: 8, text: QTY },
            },
            tags: { cdate: "arrival order (example)", cprod: "short runs", cqty: "jumbled" },
            chips: [
              { id: "date", label: "Runs in date_key (example)", metric: "runs.date.insert", format: "int", level: "warn" },
              { id: "scan", label: "Rows scanned for one day (example)", metric: "scan.insert", format: "int", level: "warn" },
            ],
            ref: SEC.SORT,
          },
        ],
      },
      body: [
        "Insertion order is simplest, but you can sort rows as SSTables do, and use the order as an index.",
        "With date_key first and product_sk second, a date range reads one stretch and each day's products group together.",
        "The first sort key collapses into long runs, while later columns stay jumbled. Try Insertion order to compare.",
      ],
      callout: { kind: "watch", text: "Pick sort keys from your common queries; the gain is largest on the first key." },
      changed: [{ sign: "~", text: "Whole rows ordered by date_key, then product_sk" }],
    }),
    step({
      id: "write",
      lesson: "8.5",
      name: "Writing",
      title: "New rows wait in memory",
      tag: "solution",
      show: ["query", "mem", "cprod"],
      camera: { focus: ["query", "mem", "cprod"], phoneFocus: ["mem", "cprod"] },
      links: { "q-mem": "active", "q-cprod": "active", "mem-cprod": "async" },
      flows: [{ link: "q-mem", op: "read", rate: "rps" }, { link: "q-cprod", op: "read", rate: "rps" }, { link: "mem-cprod", op: "write", rate: "rps" }],
      cells: { mem: { n: 3, text: ["+1", "+2", "+3"] }, cprod: { n: 8, text: PROD } },
      tags: { mem: "merged in bulk later", query: "reads both" },
      chips: [{ id: "files", label: "Column files rewritten per insert, buffered (example)", metric: "files.buffered", format: "int" }],
      body: [
        "A new sale has no slot to slip into the middle of compressed, sorted column files.",
        "Instead it goes to an in-memory sorted store, merged into new column files in bulk, as Vertica does.",
        "Queries read both, so analysts see inserts, updates and deletes at once.",
        "Your analysts keep asking for the same totals, though.",
      ],
      callout: { kind: "key", text: "An LSM-style buffer lets a column store accept writes without rewriting its files." },
      changed: [{ sign: "+", text: "An in-memory store merged into the column files in bulk" }],
    }),
  ],
};

export const columnStoreBlock: SceneBlock = {
  scene: columnStore,
  title: "Storing by column",
  covers: ["8.1", "8.2", "8.3", "8.4", "8.5"],
  metrics: columnStoreMetrics,
  source: "book",
  sourceNote: CH3_NOTE,
};
