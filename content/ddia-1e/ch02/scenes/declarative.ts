// Scene "declarative" (S6; DDIA 1e, ch. 2, Query Languages for Data; lesson.md 5.1-5.5). The book's
// sharks: an imperative loop walks the animals row by row while a declarative query lights every
// match at once; the same contrast in a browser; then MapReduce and the aggregation pipeline.
import type { Entity, Link, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH2_METRICS, CH2_NOTE, step } from "./step";

const QUERY = { book: "ddia-1e", chapter: 2, section: "Query Languages for Data" };
const WEB = { book: "ddia-1e", chapter: 2, section: "Declarative Queries on the Web" };
const MR = { book: "ddia-1e", chapter: 2, section: "MapReduce Querying" };

// Columns of three or four blocks, each 4.2 cells down the screen from the last. Panes show one
// column at a time, so different columns may share cells.
const entities: Entity[] = [
  { id: "sql", kind: "code", rows: 1, at: [-0.5, 0], label: "SQL query", priority: 3,
    explain: { line: "A question that describes the results you want", why: ["SQL is declarative: you state what, not the steps.", "The database is then free to choose how to find it."], ref: QUERY } },
  { id: "opt", kind: "load_balancer", variant: "router", at: [4, 4.2], label: "Query optimiser", priority: 3,
    explain: { line: "The database part that plans how to answer", why: ["It picks a method, such as which index to use.", "It can improve the method without you changing the query."], ref: QUERY } },
  { id: "loop", kind: "code", rows: 5, at: [3.7, 4.2], label: "JavaScript loop", priority: 3,
    explain: { line: "Hand-written code that checks animals one by one", why: ["This is imperative code: it spells out each step in order.", "The computer must follow that order, which limits shortcuts."], ref: QUERY } },
  { id: "animals", kind: "table", rows: 6, at: [8.2, 8.4], label: "animals", priority: 4,
    explain: { line: "A table of animals, including some sharks", why: ["Each row is one animal with its family.", "Both approaches are trying to pick out the sharks."], ref: QUERY } },
  // Step 5.2: the animals as a strip of rows the learner can query (names ours; sharks at 0, 3 and 6).
  { id: "strip", kind: "cells", variant: "log", cells: 8, scale: 1.15, at: [7.6, 8.4], label: "animals rows", priority: 4,
    explain: { line: "Eight rows of the animals table, one cell each", why: ["Three of them are sharks.", "How many rows a query reads, and on how many cores, sets how long it takes."], ours: true } },
  // The browser example: a navigation list styled by a CSS rule or by DOM code.
  { id: "css", kind: "code", rows: 1, at: [1, 5.2], label: "CSS rule", priority: 3,
    explain: { line: "One styling rule describing what should look highlighted", why: ["CSS says which elements match, and the browser does the rest.", "When the page changes, the styling updates by itself."], ref: WEB } },
  { id: "dom", kind: "code", rows: 6, at: [5.2, 1], label: "DOM code", priority: 3,
    explain: { line: "Code that finds page parts and recolours them", why: ["The DOM is the browser’s live tree of page elements.", "This code spells out every step and misses later changes."], ref: WEB } },
  // The same two-item menu twice, as the browser draws it: cell 0 is Sharks, cell 1 Whales; a lit
  // cell is a blue title. One copy is styled by the CSS rule, the other by the DOM code.
  { id: "pagecss", kind: "cells", variant: "column", cells: 2, scale: 1.3, at: [5.4, 9.4], label: "Page (CSS)", priority: 4,
    explain: { line: "The ocean-animals menu, styled by the CSS rule", why: ["The rule says which title is blue, not how to paint it.", "When the selected item changes, the browser re-applies the rule by itself."], ref: WEB } },
  { id: "pagedom", kind: "cells", variant: "column", cells: 2, scale: 1.3, at: [9.6, 5.2], label: "Page (DOM code)", priority: 4,
    explain: { line: "The same menu, painted by hand-written DOM code", why: ["The code set Sharks' title blue when Sharks was selected.", "Nothing takes that colour off when the selection moves."], ref: WEB } },
  // MapReduce: two December 1995 sightings emit one key each; reduce adds them.
  { id: "s1", kind: "document", rows: 3, at: [0.4, 7.4], label: "Sighting: 3 sharks", priority: 3,
    explain: { line: "One record of sharks seen at one time", why: ["It notes when they were seen and how many.", "The map step turns it into a month and a count."], ref: MR } },
  { id: "s2", kind: "document", rows: 3, at: [7.6, 0.2], label: "Sighting: 4 sharks", priority: 3,
    explain: { line: "A second shark sighting from the same month", why: ["It shares a month with the other sighting.", "So both counts are gathered together to be added."], ref: MR } },
  { id: "reduce", kind: "app_server", variant: "worker", at: [8.2, 8.2], label: "reduce", priority: 4,
    explain: { line: "A function that combines values sharing a key", why: ["It receives every count for one month and adds them.", "It has no side effects, so it can safely be rerun."], ref: MR } },
  { id: "report", kind: "table", tone: "async", rows: 2, at: [12.2, 12.4], label: "monthlySharkReport", priority: 4,
    explain: { line: "The saved totals of sharks for each month", why: ["It receives what the reduce step produces.", "You can then read the answer without recounting."], ref: MR } },
  // The aggregation pipeline's two stages, beside the SQL that does the same.
  { id: "obs", kind: "table", rows: 4, at: [-0.2, 0], label: "observations", priority: 3,
    explain: { line: "The same shark sightings, stored as table rows", why: ["Each row records one sighting and how many animals appeared.", "SQL can filter and total them in a single query."], ref: MR } },
  // MongoDB keeps the same sightings as documents, where the SQL pane keeps a table.
  { id: "obsdocs", kind: "document", rows: 4, at: [-0.2, 0], label: "observations", priority: 3,
    explain: { line: "Shark sightings stored as separate documents", why: ["Each document records one sighting and its count.", "The pipeline reads them as its starting input."], ref: MR } },
  { id: "match", kind: "code", rows: 1, at: [3.7, 4.2], label: "$match", priority: 3,
    explain: { line: "The stage that keeps only the shark sightings", why: ["A pipeline passes data through a series of stages.", "Filtering first means later stages handle less."], ref: MR } },
  { id: "group", kind: "code", rows: 2, at: [7.9, 8.4], label: "$group", priority: 3,
    explain: { line: "The stage that totals sharks for each month", why: ["It gathers documents from the same month and adds them.", "You declare the total wanted, not how to loop."], ref: MR } },
  { id: "groupby", kind: "code", rows: 2, at: [5.8, 6.3], label: "WHERE … GROUP BY", priority: 3,
    explain: { line: "One SQL clause pair that filters and totals", why: ["WHERE keeps the rows you want.", "GROUP BY gathers them by month so they can be added."], ref: MR } },
  { id: "monthly", kind: "table", tone: "async", rows: 2, at: [12.4, 12.6], label: "Sharks per month", priority: 4,
    explain: { line: "The result, with one total per month", why: ["Both the pipeline and SQL arrive at this table.", "It shows two ways of asking for the same answer."], ref: MR } },
];

const links: Link[] = [
  { id: "sql-opt", from: "sql", to: "opt", ops: ["read"], bend: "direct" },
  { id: "opt-animals", from: "opt", to: "animals", ops: ["read"], bend: "direct" },
  // Step 5.2: the optimiser splits one query across two cores.
  { id: "core1", from: "opt", to: "animals", ops: ["read"], bend: "direct", offset: -0.4 },
  { id: "core2", from: "opt", to: "animals", ops: ["read"], bend: "direct", offset: 0.4 },
  { id: "loop-animals", from: "loop", to: "animals", ops: ["read"], bend: "direct" },
  { id: "loop-strip", from: "loop", to: "strip", ops: ["read"], bend: "direct" },
  { id: "lane1", from: "opt", to: "strip", ops: ["read"], bend: "direct", offset: -0.4 },
  { id: "lane2", from: "opt", to: "strip", ops: ["read"], bend: "direct", offset: 0.4 },
  { id: "css-page", from: "css", to: "pagecss", ops: ["write"], bend: "direct" },
  { id: "dom-page", from: "dom", to: "pagedom", ops: ["write"], bend: "direct" },
  { id: "s1-reduce", from: "s1", to: "reduce", ops: ["write"] },
  { id: "s2-reduce", from: "s2", to: "reduce", ops: ["write"] },
  { id: "reduce-report", from: "reduce", to: "report", ops: ["write"], bend: "direct" },
  { id: "obs-match", from: "obsdocs", to: "match", ops: ["read"], bend: "direct" },
  { id: "match-group", from: "match", to: "group", ops: ["read"], bend: "direct" },
  { id: "group-monthly", from: "group", to: "monthly", ops: ["write"], bend: "direct" },
  { id: "obs-groupby", from: "obs", to: "groupby", ops: ["read"], bend: "direct" },
  { id: "groupby-monthly", from: "groupby", to: "monthly", ops: ["write"], bend: "direct" },
];

// Step 5.2's strip and its arithmetic (ours): a full scan reads all 8 rows, shared among the cores a
// declarative query may use; the loop runs on one core whatever you add; an index on family jumps
// straight to the 3 sharks.
const STRIP = ["Shark", "Whale", "Ray", "Shark", "Seal", "Cod", "Shark", "Eel"];
const STRIP_SHARKS = [0, 3, 6];
export const winsMetrics = (cores: number) => ({
  "wins.cores": cores,
  "wins.loop": STRIP.length, // row reads, one after another
  "wins.scan": Math.ceil(STRIP.length / cores), // the same reads, split across cores
  "wins.index": STRIP_SHARKS.length,
  "wins.rows": STRIP.length,
});

// The sharks among the animals: rows 1 and 4 (after the database moves rows: 0 and 3).
const SHARKS = [1, 4];
const MOVED = [0, 3];

export const declarative: SceneSpec = {
  id: "declarative",
  title: "Say what, not how",
  entities,
  links,
  legend: ["read", "write"],
  steps: [
    step({
      id: "what",
      lesson: "5.1",
      name: "What, not how",
      title: "Two ways for your app to ask",
      opLabels: { read: "Query" },
      tag: "setup",
      show: ["sql", "opt", "animals"],
      camera: { focus: ["sql", "opt", "animals"] },
      panes: [
        {
          label: "Imperative loop",
          show: ["loop", "animals"],
          links: { "loop-animals": "active" },
          flows: [{ link: "loop-animals", op: "read", rate: "rps" }],
          util: {},
          scan: { animals: { mode: "loop", match: SHARKS }, loop: { mode: "loop", match: [] } },
          tags: { animals: "one row at a time" },
        },
        {
          label: "Declarative SQL",
          show: ["sql", "opt", "animals"],
          links: { "sql-opt": "active", "opt-animals": "active" },
          flows: [{ link: "sql-opt", op: "read", rate: "rps" }, { link: "opt-animals", op: "read", rate: "rps" }],
          util: {},
          scan: { animals: { mode: "sweep", match: SHARKS } },
          tags: { sql: "family = 'Sharks'", opt: "picks the method" },
        },
      ],
      body: [
        "Your app now has to ask the database for data, here the sharks in the book's animals table.",
        "The Imperative loop view is **imperative**: it tells the computer which steps to take, in order.",
        "The Declarative SQL view states only the result it wants; the database picks indexes, join methods and order.",
        "Why would handing over the method be better?",
      ],
      callout: { kind: "key", text: "Declarative queries describe the result and leave the method to the optimiser." },
      changed: [{ sign: "+", text: "The animals table, with a view for each way to query it" }],
    }),
    step({
      id: "wins",
      lesson: "5.2",
      name: "Why it wins",
      title: "What the database can do with your query",
      opLabels: { read: "Query" },
      tag: "insight",
      show: ["loop", "strip"],
      predict: {
        question: "Why can a database more safely speed up or parallelise a SQL query than a hand-written loop?",
        options: [{ id: "pattern", label: "SQL says what is wanted, not the order of steps" }, { id: "hardware", label: "SQL runs on faster machines" }, { id: "short", label: "SQL text is quicker to parse" }],
        answer: "pattern",
        why: "A declarative query gives only the pattern of results, so the database is free to choose the method, the order and how to split the work.",
        ref: QUERY,
      },
      camera: { focus: ["loop", "strip"] },
      // Base: the hand-written loop, one row after another on one core.
      links: { "loop-strip": "warn" },
      cells: { strip: { text: STRIP, lit: STRIP_SHARKS, head: 7 } },
      tags: { loop: "one core, row by row" },
      chips: [
        { id: "reads", label: "Row reads one after another", metric: "wins.loop", format: "int", level: "warn" },
        { id: "cores", label: "Cores it can use", metric: "wins.cores", format: "int" },
      ],
      control: { id: "cores", label: "CPU cores", min: 1, max: 4, scale: "linear", input: "cores", unit: "cores", start: 1 },
      whatIf: {
        label: "Run the query as",
        base: "A JavaScript loop",
        options: [
          {
            id: "scan", label: "SQL, full scan", ref: QUERY,
            note: "SQL fixes no order, so the database may split the scan across the cores you allow: the longest share is {wins.scan} rows, one after another (our example).",
            show: ["sql", "opt", "strip"],
            links: { "sql-opt": "active", lane1: "active", lane2: "active" },
            flows: [{ link: "sql-opt", op: "read", rate: "rps" }, { link: "lane1", op: "read", rate: "rps" }, { link: "lane2", op: "read", rate: "rps" }],
            cells: { strip: { text: STRIP, lit: STRIP_SHARKS } },
            tags: { opt: "cores in use: {wins.cores}" },
            chips: [
              { id: "reads", label: "Row reads one after another", metric: "wins.scan", format: "int" },
              { id: "cores", label: "Cores it can use", metric: "wins.cores", format: "int" },
            ],
          },
          {
            id: "index", label: "SQL, index on family", ref: QUERY,
            note: "The same query, unchanged: the optimiser sees an index on family and jumps straight to the sharks.",
            show: ["sql", "opt", "strip"],
            links: { "sql-opt": "active", lane1: "active" },
            flows: [{ link: "sql-opt", op: "read", rate: "rps" }, { link: "lane1", op: "read", rate: "rps" }],
            cells: { strip: { text: STRIP, lit: STRIP_SHARKS, head: 6, jump: true } },
            tags: { opt: "uses the index" },
            chips: [
              { id: "reads", label: "Rows read", metric: "wins.index", format: "int" },
              { id: "cores", label: "Cores it can use", metric: "wins.cores", format: "int" },
            ],
          },
        ],
      },
      body: [
        "Declarative queries are shorter, and the engine stays hidden, so its makers can speed it up under your old queries.",
        "SQL promises no order, so the database may reorganise rows freely.",
        "With a loop, it cannot tell whether your code relies on the order, so it runs as written, on one core.",
        "Add cores and switch to SQL: a result pattern splits across cores, and an index needs no change to your query.",
      ],
      callout: { kind: "key", text: "Declarative languages leave room to optimise and to run in parallel." },
      changed: [{ sign: "+", text: "The animals as rows; a cores slider and loop, scan or index switches" }],
    }),
    step({
      id: "browser",
      lesson: "5.3",
      name: "In the browser",
      title: "The same contrast in your app's front end",
      tag: "insight",
      show: ["css", "pagecss", "dom", "pagedom"],
      camera: { focus: ["css", "pagecss", "dom", "pagedom"] },
      // Before the click: Sharks is selected, and both pages show its title blue. The DOM code's
      // cursor walks its lines one by one; the CSS rule matches in one sweep.
      links: { "css-page": "active", "dom-page": "active" },
      scan: { dom: { mode: "loop", match: [] }, css: { mode: "sweep", match: [0] } },
      cells: {
        pagecss: { text: ["Sharks", "Whales"], lit: [0] },
        pagedom: { text: ["Sharks", "Whales"], lit: [0] },
      },
      tags: { css: "li.selected > p" },
      whatIf: {
        label: "The reader clicks",
        base: "Sharks selected",
        options: [
          {
            id: "whales", label: "Select Whales", ref: WEB,
            note: "The selected class moves to Whales. The CSS page follows by itself; the DOM code painted Sharks once and never takes the blue off, so both titles stay blue.",
            cells: {
              pagecss: { text: ["Sharks", "Whales"], lit: [1] },
              pagedom: { text: ["Sharks", "Whales"], lit: [0, 1] },
            },
            flags: [{ at: "pagedom", text: "Sharks stays blue", level: "warn" }],
          },
        ],
      },
      body: [
        "Your app's web page shows the same split: one menu, Sharks and Whales, styled two ways.",
        "On the left, one CSS rule says a p directly inside the selected li gets a blue background.",
        "On the right, JavaScript walks the page node by node and paints the title: long, hard to read and buggy.",
        "Select Whales and watch which page keeps up.",
      ],
      callout: { kind: "key", text: "Declarative patterns stay correct as things change and get faster for free." },
      changed: [{ sign: "+", text: "The ocean-animals menu twice, one styled by CSS, one by DOM code; a switch selects Whales" }],
    }),
    step({
      id: "mapreduce",
      lesson: "5.4",
      name: "MapReduce",
      title: "MapReduce: between the two",
      opLabels: { write: "Emit" },
      tag: "insight",
      show: ["s1", "s2", "reduce", "report"],
      links: { "s1-reduce": "active", "s2-reduce": "active", "reduce-report": "active" },
      flows: [{ link: "s1-reduce", op: "write", rate: "rps" }, { link: "s2-reduce", op: "write", rate: "rps" }, { link: "reduce-report", op: "write", rate: "rps" }],
      linkTags: { "s1-reduce": "emit 3", "s2-reduce": "emit 4" },
      tags: { reduce: "key 1995-12", report: "1995-12: 7" },
      camera: { focus: ["s1", "s2", "reduce", "report"] },
      body: [
        "Suppose your app logs every shark sighting and needs a count per month, across many machines.",
        "**MapReduce** splits that into two pure functions you supply, map and reduce, which the framework calls over and over.",
        "Pure means they use only their inputs, with no side effects.",
        "It is neither fully declarative nor fully imperative.",
      ],
      callout: { kind: "key", text: "Because map and reduce are pure, the database can schedule them freely and rerun them after a crash." },
      changed: [{ sign: "+", text: "Two sightings emit one key; reduce adds them" }],
    }),
    step({
      id: "pipeline",
      lesson: "5.5",
      name: "Pipeline",
      title: "NoSQL reinvents SQL",
      opLabels: { read: "Input", write: "Result" },
      tag: "recap",
      show: ["obsdocs", "match", "group", "monthly"],
      camera: { focus: ["obsdocs", "match", "group", "monthly"] },
      panes: [
        {
          label: "Aggregation pipeline",
          show: ["obsdocs", "match", "group", "monthly"],
          links: { "obs-match": "active", "match-group": "active", "group-monthly": "active" },
          flows: [{ link: "obs-match", op: "read", rate: "rps" }, { link: "match-group", op: "read", rate: "rps" }, { link: "group-monthly", op: "write", rate: "rps" }],
          util: {},
          // The two December shark sightings (lit) pass $match; $group adds them: 3 + 4.
          scan: { obsdocs: { mode: "sweep", match: [1, 3] } },
          tags: { match: "like WHERE", group: "like GROUP BY", monthly: "1995-12: 7" },
        },
        {
          label: "SQL",
          show: ["obs", "groupby", "monthly"],
          links: { "obs-groupby": "active", "groupby-monthly": "active" },
          flows: [{ link: "obs-groupby", op: "read", rate: "rps" }, { link: "groupby-monthly", op: "write", rate: "rps" }],
          util: {},
          scan: { obs: { mode: "sweep", match: [1, 3] } },
          tags: { monthly: "1995-12: 7" },
        },
      ],
      body: [
        "Two carefully matched functions are harder to write than one query, and give the optimiser less to work with.",
        "So MongoDB added a declarative **aggregation pipeline** for the same job; compare its two stages with the SQL view.",
        "Your profiles keep linking to more things, though. What model suits data where everything connects?",
      ],
      callout: { kind: "watch", text: "A NoSQL query language can drift back towards SQL's features under a different syntax." },
      changed: [{ sign: "~", text: "The shark count as two pipeline stages" }],
    }),
  ],
};

export const declarativeBlock: SceneBlock = {
  scene: declarative,
  title: "The sharks: declarative queries",
  covers: ["5.1", "5.2", "5.3", "5.4", "5.5"],
  featured: true,
  metrics: (cores: number) => ({ ...CH2_METRICS, ...winsMetrics(cores) }),
  source: "book",
  sourceNote: CH2_NOTE,
};
