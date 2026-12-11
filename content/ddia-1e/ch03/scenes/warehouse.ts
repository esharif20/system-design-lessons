// Scene "warehouse" (S10; DDIA 1e, ch. 3, Transaction Processing or Analytics?, Data Warehousing, Stars
// and Snowflakes and Aggregation; lesson.md 7.1-7.3, 8.6). Why analytics moved to its own database,
// the star schema of Fig 3-9, and what a materialised view or data cube (Fig 3-12) saves and loses.
import type { Entity, Link, Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH3_NOTE, CH3_RPS, SEC, onScreen, step } from "./step";

// Our example counts, except the three source systems of Fig 3-8 and the five dimensions of Fig 3-9.
export function warehouseMetrics(_slider: number): Metrics {
  return {
    rps: CH3_RPS,
    "q.oltp": 3, // records one OLTP query touches
    "q.olap": 5_000_000, // records one analytic scan touches
    "etl.sources": 3, // Fig 3-8
    "dims.count": 5, // Fig 3-9
    "join.star": 1,
    "join.snow": 2,
    "view.raw": 1_000_000,
    "view.mat": 100,
    "view.cube": 20,
    "write.virtual": 0,
    "write.mat": 1,
    "write.cube": 1,
    "ask.cell": 1, // one stored cell answers product 32 on 140101
    "ask.total": 1, // one stored total answers all of 140101
    "ask.raw": 1_000_000, // with no price dimension, the question scans the raw rows (example, as view.raw)
  };
}

const DB1 = onScreen(-150, -90, 2.4, 2);
const DB2 = onScreen(-150, 30, 2.4, 2);
const DB3 = onScreen(-150, 150, 2.4, 2);
const AN = onScreen(150, -90, 1.2, 1.2);
const FACT = onScreen(0, 30, 2.4, 2);
const VIEW = onScreen(200, 30, 2.4, 2);

const entities: Entity[] = [
  { id: "cust", kind: "client", at: onScreen(-150, -210, 2, 2), label: "Customers", priority: 3,
    explain: { line: "Shoppers using the online store", why: ["They make many small requests that need fast answers.", "They touch only a few records each."], ref: SEC.OLTP } },
  { id: "sales", kind: "database", at: DB1, label: "sales DB", priority: 5,
    explain: { line: "A transaction-processing database for orders", why: ["It looks up a few records by key through an index.", "Its team keeps it highly available and low-latency."], ref: SEC.OLTP } },
  { id: "stock", kind: "database", at: DB2, label: "inventory DB", priority: 4,
    explain: { line: "The warehouse workers' stock records", why: ["A stock-keeping app updates it all day.", "It is one of many systems the company runs."], ref: SEC.WAREHOUSE } },
  { id: "geo", kind: "database", at: DB3, label: "geo DB", priority: 4,
    explain: { line: "The truck drivers' route data", why: ["A vehicle route planner uses it.", "It is run by its own team, largely autonomously."], ref: SEC.WAREHOUSE } },
  { id: "etl", kind: "app_server", variant: "worker", at: onScreen(0, 30, 2, 2), label: "ETL", priority: 4,
    explain: { line: "Extract, transform and load the data", why: ["It pulls data from each system by dump or by update stream.", "It reshapes and cleans the data before loading it."], ref: SEC.WAREHOUSE } },
  { id: "wh", kind: "database", tone: "storage", at: onScreen(150, 30, 2.4, 2), label: "data warehouse", priority: 5,
    explain: { line: "A read-only copy built for analysis", why: ["Analysts can run scans without hurting transactions.", "Its schema is shaped for analytic queries."], ref: SEC.WAREHOUSE } },
  { id: "analyst", kind: "author", variant: "person", at: AN, label: "Analyst", priority: 4,
    explain: { line: "An internal user asking business questions", why: ["Their queries scan millions of records for aggregates.", "They are far fewer than customers."], ref: SEC.OLTP } },
  { id: "fact", kind: "table", rows: 3, cols: 5, at: FACT, label: "fact_sales", priority: 5,
    explain: { line: "One row per sale event, at the centre", why: ["Some columns are attributes such as net price.", "Others are foreign keys into the dimension tables."], ref: SEC.STARS } },
  { id: "dprod", kind: "table", rows: 3, at: onScreen(-200, -30, 2.4, 2), label: "dim_product", priority: 4,
    explain: { line: "One row per product type", why: ["It holds the SKU, description, brand and category.", "A sale row refers to it by product_sk."], ref: SEC.STARS } },
  { id: "dstore", kind: "table", rows: 3, at: onScreen(200, 90, 2.4, 2), label: "dim_store", priority: 4,
    explain: { line: "The store dimension: one row per shop", why: ["It records where each sale took place.", "Fact rows point at it through the store_sk foreign key."], ref: SEC.STARS } },
  { id: "ddate", kind: "table", rows: 3, at: onScreen(0, -130, 2.4, 2), label: "dim_date", priority: 4,
    explain: { line: "One row per day, with extra facts", why: ["It can mark public holidays, which a bare timestamp cannot.", "A sale row refers to it by date_key."], ref: SEC.STARS } },
  { id: "dbrand", kind: "table", rows: 2, at: onScreen(-370, -60, 2.4, 2), label: "dim_brand", priority: 4,
    explain: { line: "Brand details split out of the product", why: ["A snowflake schema normalises dimensions this way.", "It adds a join to reach a brand."], ref: SEC.STARS } },
  { id: "dcat", kind: "table", rows: 2, at: onScreen(-370, 140, 2.4, 2), label: "dim_category", priority: 4,
    explain: { line: "Category details split out of the product", why: ["It is a sub-dimension of the product.", "Stars keep it inside dim_product instead."], ref: SEC.STARS } },
  { id: "vq", kind: "code", rows: 2, at: VIEW, label: "virtual view", priority: 4,
    explain: { line: "A shorthand query, expanded when read", why: ["Nothing is stored beyond the query's text.", "Every read recomputes from the raw rows."], ref: SEC.CUBES } },
  { id: "mview", kind: "table", rows: 3, tone: "storage", at: VIEW, label: "materialised view", priority: 4,
    explain: { line: "A copy of a query's results on disk", why: ["It must be updated when the underlying data changes.", "Whether reads actually speed up depends on the case."], ref: SEC.CUBES } },
  { id: "cube", kind: "cells", variant: "log", cells: 25, rows: 5, tone: "storage", at: onScreen(300, 40, 5.2, 5.2), label: "data cube", priority: 5,
    explain: { line: "A grid of sums by date and product", why: ["Each cell is the SUM of net_price for one date and product.", "Totals along a row or column drop one dimension."], ref: SEC.CUBES } },
];

const links: Link[] = [
  { id: "cust-sales", from: "cust", to: "sales", ops: ["read", "write"], bend: "direct" },
  { id: "an-sales", from: "analyst", to: "sales", ops: ["read"], bend: "direct" },
  { id: "sales-etl", from: "sales", to: "etl", ops: ["read"], bend: "direct" },
  { id: "stock-etl", from: "stock", to: "etl", ops: ["read"], bend: "direct" },
  { id: "geo-etl", from: "geo", to: "etl", ops: ["read"], bend: "direct" },
  { id: "etl-wh", from: "etl", to: "wh", ops: ["write"], bend: "direct" },
  { id: "an-wh", from: "analyst", to: "wh", ops: ["read"], bend: "direct" },
  { id: "fact-dprod", from: "fact", to: "dprod", ops: ["read"], bend: "direct" },
  { id: "fact-dstore", from: "fact", to: "dstore", ops: ["read"], bend: "direct" },
  { id: "fact-ddate", from: "fact", to: "ddate", ops: ["read"], bend: "direct" },
  { id: "dprod-dbrand", from: "dprod", to: "dbrand", ops: ["read"], bend: "direct" },
  { id: "dprod-dcat", from: "dprod", to: "dcat", ops: ["read"], bend: "direct" },
  { id: "fact-vq", from: "fact", to: "vq", ops: ["read"], bend: "direct" },
  { id: "fact-mview", from: "fact", to: "mview", ops: ["write"], bend: "direct" },
  { id: "fact-cube", from: "fact", to: "cube", ops: ["write"], bend: "direct" },
  { id: "an-cube", from: "analyst", to: "cube", ops: ["read"], bend: "direct" },
];

// Fig 3-12: row 140101 and the product 32 column are the book's; the rest of the grid is left blank.
const CUBE_TEXT = Array.from({ length: 25 }, (_, i) => {
  const first = ["149.6", "31.01", "84.58", "28.18", "SUM"];
  const col32 = ["", "132.18", "196.75", "178.36", "SUM"];
  if (i < 5) return first[i];
  if (i % 5 === 0) return col32[i / 5];
  return "";
});
const CUBE_TOTALS = [4, 9, 14, 19, 20, 21, 22, 23, 24];

const OLTP = ["cust", "sales", "analyst"];
const PIPE = ["sales", "stock", "geo", "etl", "wh", "analyst"];
const STAR = ["fact", "dprod", "dstore", "ddate"];
const SNOW = ["fact", "dprod", "dbrand", "dcat"];

export const warehouse: SceneSpec = {
  id: "warehouse",
  title: "Analytics gets its own database",
  entities,
  links,
  legend: ["read", "write"],
  steps: [
    step({
      id: "oltp",
      lesson: "7.1",
      name: "OLTP and OLAP",
      title: "Your analysts arrive",
      tag: "problem",
      show: OLTP,
      camera: { focus: OLTP, phoneFocus: ["sales", "analyst"] },
      links: { "cust-sales": "active", "an-sales": "warn" },
      flows: [{ link: "cust-sales", op: "read", rate: "rps" }, { link: "cust-sales", op: "write", rate: "rps" }, { link: "an-sales", op: "read", rate: "rps" }],
      tags: { cust: "few records by key", analyst: "scans for aggregates" },
      flags: [{ at: "sales", text: "Big scans slow shoppers", level: "warn" }],
      chips: [
        { id: "oltp", label: "Records per OLTP query (example)", metric: "q.oltp", format: "int" },
        { id: "olap", label: "Records per analytic query (example)", metric: "q.olap", format: "int", level: "warn" },
      ],
      body: [
        "Your app's database serves a few records by key and small writes from user input.",
        "Now an analyst's query scans millions of sales rows and returns one sum.",
        "The split between the two kinds of query is not always clear-cut, but here the small requests around the scan slow down.",
        "Where should the analysts' queries go instead?",
      ],
      callout: { kind: "watch", text: "Ad hoc scans on a live OLTP database slow its transactions, so database administrators resist them." },
      changed: [{ sign: "+", text: "An analyst's scan on the sales database" }],
    }),
    step({
      id: "etl",
      lesson: "7.2",
      name: "Data warehouse",
      title: "Extract, transform, load",
      tag: "solution",
      show: PIPE,
      camera: { focus: PIPE, phoneFocus: ["etl", "wh", "analyst"] },
      links: { "sales-etl": "active", "stock-etl": "active", "geo-etl": "active", "etl-wh": "active", "an-wh": "active" },
      flows: [
        { link: "sales-etl", op: "read", rate: "rps" }, { link: "stock-etl", op: "read", rate: "rps" }, { link: "geo-etl", op: "read", rate: "rps" },
        { link: "etl-wh", op: "write", rate: "rps" }, { link: "an-wh", op: "read", rate: "rps" },
      ],
      tags: { etl: "dump or update stream" },
      chips: [{ id: "src", label: "Source systems (Fig 3-8)", metric: "etl.sources", format: "int" }],
      whatIf: {
        label: "Where analysts query",
        base: "Warehouse",
        options: [
          {
            id: "direct",
            label: "OLTP directly",
            note: "Analysts run ad hoc queries on the live sales database. Such queries are often expensive, scanning much of the data, and can slow the transactions running alongside them.",
            show: OLTP,
            links: { "cust-sales": "active", "an-sales": "warn" },
            flows: [{ link: "cust-sales", op: "read", rate: "rps" }, { link: "an-sales", op: "read", rate: "rps" }],
            flags: [{ at: "sales", text: "Scans slow shoppers", level: "warn" }],
            chips: [{ id: "olap", label: "Records per analytic query (example)", metric: "q.olap", format: "int", level: "warn" }],
            ref: SEC.WAREHOUSE,
          },
        ],
      },
      body: [
        "A **data warehouse** is a separate, read-only copy of the data from all your OLTP systems.",
        "ETL pulls data out by a periodic dump or an update stream, reshapes and cleans it, then loads it.",
        "Analysts now query freely; try the OLTP directly option to compare.",
        "But what shape should the data take inside?",
      ],
      callout: { kind: "key", text: "Large enterprises nearly all have a warehouse; small companies, with few systems and little data, probably do not." },
      changed: [{ sign: "+", text: "A warehouse fed by ETL from three systems" }],
    }),
    step({
      id: "star",
      lesson: "7.3",
      name: "Star schema",
      title: "A fact table with dimensions around it",
      tag: "insight",
      show: STAR,
      camera: { focus: STAR },
      links: { "fact-dprod": "active", "fact-dstore": "active", "fact-ddate": "active" },
      tags: { fact: "140102 · product 31 · store 3", dprod: "31: Fish food", dstore: "3: Palo Alto CA", ddate: "140102: Thu, 2 Jan 2014" },
      chips: [
        { id: "dims", label: "Dimension tables (Fig 3-9)", metric: "dims.count", format: "int" },
        { id: "join", label: "Joins to reach a brand (example)", metric: "join.star", format: "int" },
      ],
      body: [
        "Each row of fact_sales, the **fact table**, is one event: a customer buying a product.",
        "Its attributes, such as net price, sit beside foreign keys to dimension tables saying who, what, where and when.",
        "Drawn out, the dimensions surround it like rays, which gives the **star schema** its name.",
        "What if a dimension is split further?",
      ],
      callout: { kind: "key", text: "Dimensions can carry extra facts: a date table can mark public holidays so queries can compare them." },
      changed: [{ sign: "+", text: "A fact row with keys 140102, 31 and 3" }],
    }),
    step({
      id: "snow",
      lesson: "7.3",
      name: "Snowflake",
      title: "Splitting a dimension further",
      tag: "recap",
      show: SNOW,
      camera: { focus: SNOW },
      links: { "fact-dprod": "active", "dprod-dbrand": "active", "dprod-dcat": "active" },
      tags: { dprod: "brand, category split out" },
      chips: [{ id: "join", label: "Joins to reach a brand (example)", metric: "join.snow", format: "int", level: "warn" }],
      body: [
        "A **snowflake schema** splits dimensions into sub-dimensions, here separate brand and category tables.",
        "It is more normalised, but reaching a brand now takes an extra join.",
        "Star schemas are often preferred because analysts find them simpler.",
        "Next: how should a warehouse lay out such huge tables?",
      ],
      callout: { kind: "watch", text: "Snowflakes trade simpler queries for less duplicated data." },
      changed: [{ sign: "+", text: "Brand and category tables behind dim_product" }],
    }),
    step({
      id: "views",
      lesson: "8.6",
      name: "Cached aggregates",
      title: "Do not recompute the same sums",
      tag: "problem",
      show: ["fact", "vq"],
      camera: { focus: ["fact", "vq"] },
      links: { "fact-vq": "active" },
      flows: [{ link: "fact-vq", op: "read", rate: "rps" }],
      tags: { vq: "expanded on every read" },
      chips: [
        { id: "rows", label: "Rows read per answer (example)", metric: "view.raw", format: "int", level: "warn" },
        { id: "writes", label: "Copies updated per write (example)", metric: "write.virtual", format: "int" },
      ],
      whatIf: {
        label: "Keeping a summary",
        base: "Virtual view",
        options: [
          {
            id: "mat",
            label: "Materialised view",
            note: "A copy of the results is written to disk, so each write must update it. Whether reads then get faster depends on the case.",
            show: ["fact", "mview"],
            links: { "fact-mview": "active" },
            flows: [{ link: "fact-mview", op: "write", rate: "rps" }],
            tags: { mview: "a stored copy" },
            chips: [
              { id: "rows", label: "Rows read per answer (example)", metric: "view.mat", format: "int" },
              { id: "writes", label: "Copies updated per write (example)", metric: "write.mat", format: "int", level: "warn" },
            ],
            ref: SEC.CUBES,
          },
          {
            id: "cube",
            label: "Data cube",
            note: "A grid of aggregates by dimension is a special case of a materialised view: fast for what it holds, and updated on write.",
            show: ["fact", "cube"],
            links: { "fact-cube": "active" },
            flows: [{ link: "fact-cube", op: "write", rate: "rps" }],
            cells: { cube: { n: 25, text: CUBE_TEXT } },
            tags: { cube: "date by product" },
            chips: [
              { id: "rows", label: "Rows read per answer (example)", metric: "view.cube", format: "int" },
              { id: "writes", label: "Copies updated per write (example)", metric: "write.cube", format: "int", level: "warn" },
            ],
            ref: SEC.CUBES,
          },
        ],
      },
      body: [
        "Warehouse queries often use COUNT, SUM, AVG, MIN or MAX, and many reuse the same aggregates.",
        "This virtual view is a shorthand query, expanded every time it is read.",
        "Try the Materialised view option: a copy of the results on disk, updated whenever the data changes.",
      ],
      callout: { kind: "watch", text: "A copy makes writes dearer, which is why OLTP databases seldom use them." },
      changed: [{ sign: "+", text: "A view over the fact table" }],
    }),
    step({
      id: "cube",
      lesson: "8.6",
      name: "Data cube",
      title: "Sums by date and product",
      tag: "solution",
      show: ["fact", "cube", "analyst"],
      camera: { focus: ["fact", "cube", "analyst"], phoneFocus: ["cube", "analyst"] },
      links: { "fact-cube": "active", "an-cube": "active" },
      flows: [{ link: "fact-cube", op: "write", rate: "rps" }, { link: "an-cube", op: "read", rate: "rps" }],
      cells: { cube: { n: 25, text: CUBE_TEXT, lit: CUBE_TOTALS } },
      tags: { cube: "140101 row total: 40710.53", analyst: "sums along one dimension" },
      predict: {
        question: "Can the date by product cube tell you the sales from items priced over $100?",
        options: [{ id: "yes", label: "Yes, sum the cells" }, { id: "no", label: "No, price is absent" }, { id: "some", label: "Only per day" }],
        answer: "no",
        why: "Price is not a dimension of the cube, so those sales cannot be separated out. That is why warehouses keep as much raw data as they can.",
        ref: SEC.CUBES,
      },
      body: [
        "Each cell of this **data cube** is the SUM of net_price for one date and one product.",
        "Summing along a row gives a date's sales over all products, and along a column a product's over all dates.",
        "Product 32 on 140101 is 149.60, and that date's row totals 40710.53.",
        "Is there anything a cube cannot answer?",
      ],
      callout: { kind: "key", text: "Some queries become very fast because the sums are already done. Five dimensions work the same way." },
      changed: [{ sign: "+", text: "A grid of sums with row and column totals" }],
    }),
    step({
      id: "limit",
      lesson: "8.6",
      name: "Cube limit",
      title: "What the cube cannot answer",
      tag: "recap",
      show: ["fact", "cube", "analyst"],
      camera: { focus: ["fact", "cube", "analyst"], phoneFocus: ["cube", "analyst"] },
      links: { "an-cube": "cut", "fact-cube": "off" },
      cells: { cube: { n: 25, text: CUBE_TEXT } },
      flags: [{ at: "cube", text: "No price dimension", level: "bad" }, { at: "fact", text: "Raw rows can answer it", level: "warn" }],
      tags: { analyst: "items over $100?" },
      chips: [{ id: "read", label: "Rows read (example)", metric: "ask.raw", format: "int", level: "warn" }],
      whatIf: {
        label: "Ask the cube",
        base: "Items over $100",
        options: [{
          id: "cell",
          label: "Product 32 on 140101",
          note: "One stored cell holds the answer, 149.60: {ask.cell} cell read, no rows scanned.",
          show: ["fact", "cube", "analyst"],
          highlight: ["cube"],
          links: { "an-cube": "active" },
          flows: [{ link: "an-cube", op: "read", rate: "rps" }],
          cells: { cube: { n: 25, text: CUBE_TEXT, lit: [0] } },
          tags: { analyst: "product 32, 140101" },
          chips: [{ id: "read", label: "Cells read", metric: "ask.cell", format: "int" }],
          ref: SEC.CUBES,
        }, {
          id: "total",
          label: "All products on 140101",
          note: "The row's total is stored too, 40710.53: {ask.total} cell read instead of summing the day's sales.",
          show: ["fact", "cube", "analyst"],
          highlight: ["cube"],
          links: { "an-cube": "active" },
          flows: [{ link: "an-cube", op: "read", rate: "rps" }],
          cells: { cube: { n: 25, text: CUBE_TEXT, lit: [4] } },
          tags: { analyst: "all of 140101" },
          chips: [{ id: "read", label: "Cells read", metric: "ask.total", format: "int" }],
          ref: SEC.CUBES,
        }],
      },
      body: [
        "Price is not one of the cube's dimensions, so it cannot give the share of sales from items over $100.",
        "A grid of sums is less flexible than the raw data.",
        "So warehouses keep as much raw data as they can, and use cubes only to speed up certain queries.",
        "Ask the cube: a stored cell or total answers at once, but price sends you back to the raw rows.",
      ],
      callout: { kind: "watch", text: "A cube answers only the questions its dimensions were chosen for." },
      changed: [{ sign: "~", text: "The question falls back to the raw fact table" }],
    }),
  ],
};

export const warehouseBlock: SceneBlock = {
  scene: warehouse,
  title: "Analytics gets its own database",
  covers: ["7.1", "7.2", "7.3", "8.6"],
  metrics: warehouseMetrics,
  source: "book",
  sourceNote: CH3_NOTE,
};
