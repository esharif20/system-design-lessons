// Scene "schema" (S5; DDIA 1e, ch. 2, Schema flexibility in the document model; lesson.md 4.2-4.4).
// The same writes stored two ways: through a gate that checks each record against a schema, or
// stored as they come and made sense of by the code that reads them.
import type { Entity, Link, PaneSpec, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH2_METRICS, CH2_NOTE, step } from "./step";

const TODAY = { book: "ddia-1e", chapter: 2, section: "Relational Versus Document Databases Today" };

// Two columns that share a floor: each pane shows one, so they can stand in the same cells.
const entities: Entity[] = [
  { id: "src", kind: "client", at: [0.2, 0.4], label: "App writes", priority: 3,
    explain: { line: "Your own application sending new records in", why: ["It produces the data that the database must keep.", "Its record shape can change as the app gains features."], ref: TODAY } },
  { id: "partner", kind: "author", at: [0.4, 0.4], label: "Partner system", priority: 3,
    explain: { line: "An outside system whose data you do not control", why: ["It sends records that may differ in shape.", "You cannot make it follow your rules."], ref: TODAY } },
  { id: "gate", kind: "app_server", variant: "monitor", tone: "neutral", at: [4.2, 4.2], label: "Schema check", priority: 4,
    explain: { line: "A check that each record matches the agreed shape", why: ["A schema lists which fields exist and what kind they are.", "The database rejects writes that do not fit."], ref: TODAY } },
  { id: "table", kind: "table", rows: 4, at: [8.2, 8.4], label: "users table", priority: 4,
    explain: { line: "A table where every row has the same columns", why: ["Only data that matches the declared columns gets in.", "Adding a new field means changing the table first."], ref: TODAY } },
  { id: "store", kind: "document", rows: 5, at: [4.2, 4], label: "Stored as is", priority: 4,
    explain: { line: "Documents saved in whatever shape they arrive", why: ["The database does not check their fields on the way in.", "Old and new shapes can therefore sit side by side."], ref: TODAY } },
  { id: "reader", kind: "app_server", variant: "worker", at: [8.4, 8.4], label: "Reading code", priority: 4,
    explain: { line: "Program code that interprets documents when reading them", why: ["It expects certain fields, so a schema is implied here.", "It must cope with every shape that was saved."], ref: TODAY } },
  // The split-a-field step draws the records themselves, side by side: three users rows of
  // (name | first | last) cells on the left, three stored documents on the right. Names are ours.
  { id: "rows", kind: "cells", variant: "page", rows: 3, cells: 9, scale: 1.25, at: [5.2, 9.2], label: "users rows", priority: 4,
    explain: { line: "Three rows of the users table: name, first_name, last_name", why: ["Every row has the same columns, so the new ones start empty.", "Filling them means rewriting every row: a backfill."], ref: TODAY } },
  { id: "docs", kind: "cells", variant: "column", cells: 3, scale: 1.25, at: [5.2, 1], label: "Stored documents", priority: 4,
    explain: { line: "Three profile documents, old and new shapes side by side", why: ["Old ones hold one name field; new ones hold first and last.", "Nothing rewrites the old ones; the reading code copes."], ref: TODAY } },
  { id: "gate2", kind: "app_server", variant: "monitor", tone: "neutral", at: [1, 5.2], label: "Schema check", priority: 3,
    explain: { line: "The database's check that each row matches the table's columns", why: ["New columns must be declared before rows can hold them.", "ALTER TABLE declares them; UPDATE fills them."], ref: TODAY } },
  { id: "reader2", kind: "app_server", variant: "worker", at: [9.4, 5.2], label: "Reading code", priority: 3,
    explain: { line: "Code that splits an old name as it reads", why: ["It finds no first_name, so it splits the full name.", "New documents pass straight through."], ref: TODAY } },
];

// Our example rate for the backfill (not the book's): a large table's UPDATE rewrites every row.
export const BACKFILL_ROWS_PER_S = 10_000;
export const splitMetrics = (rows: number) => ({ "split.rows": rows, "split.days": rows / BACKFILL_ROWS_PER_S / 86_400, "split.none": 0 });

const OLD = ["Ada Li", "", "", "Bo Wu", "", "", "Cy Ng", "", ""];
const FILLED = ["Ada Li", "Ada", "Li", "Bo Wu", "Bo", "Wu", "Cy Ng", "Cy", "Ng"];
const DOCS = { text: ["Ada Li", "Bo|Wu", "Cy Ng"] }; // documents 0 and 2 are old (one name); 1 is new (split)

const links: Link[] = [
  { id: "gate-rows", from: "gate2", to: "rows", ops: ["write"], bend: "direct" },
  { id: "docs-reader", from: "docs", to: "reader2", ops: ["read"], bend: "direct" },
  { id: "src-gate", from: "src", to: "gate", ops: ["write"], bend: "direct" },
  { id: "gate-table", from: "gate", to: "table", ops: ["write"], bend: "direct" },
  { id: "src-store", from: "src", to: "store", ops: ["write"], bend: "direct" },
  { id: "store-reader", from: "store", to: "reader", ops: ["read"], bend: "direct" },
  { id: "p-gate", from: "partner", to: "gate", ops: ["write"], bend: "direct" },
  { id: "p-store", from: "partner", to: "store", ops: ["write"], bend: "direct" },
];

const WRITE = ["src", "gate", "table"];
const READ = ["src", "store", "reader"];

const onWrite = (extra: Partial<PaneSpec> = {}): PaneSpec => ({
  label: "Schema-on-write",
  show: WRITE,
  links: { "src-gate": "active", "gate-table": "active" },
  flows: [{ link: "src-gate", op: "write", rate: "rps" }, { link: "gate-table", op: "write", rate: "rps" }],
  util: {},
  ...extra,
});
const onRead = (extra: Partial<PaneSpec> = {}): PaneSpec => ({
  label: "Schema-on-read",
  show: READ,
  links: { "src-store": "active", "store-reader": "active" },
  flows: [{ link: "src-store", op: "write", rate: "rps" }, { link: "store-reader", op: "read", rate: "rps" }],
  util: {},
  ...extra,
});

export const schema: SceneSpec = {
  id: "schema",
  title: "Schema on write or on read",
  entities,
  links,
  legend: ["write", "read", "fail"],
  steps: [
    step({
      id: "when",
      lesson: "4.2",
      name: "When it applies",
      title: "Every app has a schema. When is it checked?",
      opLabels: { fail: "Rejected" },
      tag: "insight",
      show: [...WRITE, "store", "reader"],
      camera: { focus: WRITE },
      panes: [
        onWrite({
          flows: [{ link: "src-gate", op: "write", rate: "rps" }, { link: "src-gate", op: "fail", rate: "rps" }, { link: "gate-table", op: "write", rate: "rps" }],
          flags: [{ at: "gate", text: "Unknown column: rejected (example)", level: "warn" }],
        }),
        onRead({ tags: { reader: "expects a shape" } }),
      ],
      body: [
        "Calling document databases \"schemaless\" misleads: your code reading a profile still expects certain fields.",
        "In the Schema-on-write view, the database checks that structure on every write.",
        "In the Schema-on-read view, it applies only when data is read: **schema-on-read**.",
        "Which helps when the structure changes?",
      ],
      callout: { kind: "key", text: "Reading code usually assumes a schema anyway. The choice is whether the database enforces it on write." },
      changed: [{ sign: "+", text: "A write path with a schema check, and one without" }],
    }),
    step({
      id: "split",
      lesson: "4.3",
      name: "Split a field",
      title: "You split the name field in two",
      tag: "problem",
      show: ["gate2", "rows", "docs", "reader2"],
      predict: {
        question: "A large relational table gets new name columns, and every row is filled in. Which part is likely to be slow?",
        options: [{ id: "alter", label: "Adding the columns" }, { id: "fill", label: "Filling every row" }, { id: "app", label: "Changing the app's code" }],
        answer: "fill",
        why: "ALTER TABLE is usually fast. Rewriting every row of a large table will probably take a long time, on any database.",
        ref: TODAY,
      },
      camera: { focus: ["gate2", "rows", "docs", "reader2"] },
      // Before: the columns exist (ALTER is fast) but are empty; the documents sit in both shapes.
      links: { "gate-rows": "idle", "docs-reader": "idle" },
      cells: { rows: { text: OLD }, docs: DOCS },
      tags: { gate2: "ALTER TABLE: fast", reader2: "no reads yet" },
      chips: [
        { id: "rows", label: "Rows in the table", metric: "split.rows", format: "int" },
        { id: "backfill", label: "Backfill at 10,000 rows/s (our example)", metric: "split.days", format: "days", level: "warn" },
      ],
      control: { id: "rows", label: "Rows in the table", min: 1_000, max: 100_000_000, scale: "log", input: "rows", unit: "rows", start: 1_000_000 },
      whatIf: {
        label: "Do the change",
        base: "Columns added",
        options: [
          {
            id: "backfill", label: "Run the backfill", ref: TODAY,
            note: "UPDATE walks every row and splits its name: {split.rows} rows take {split.days|days} at our example rate. The documents are untouched.",
            links: { "gate-rows": "active", "docs-reader": "idle" },
            flows: [{ link: "gate-rows", op: "write", rate: "rps", quiet: true }],
            cells: { rows: { text: FILLED, stale: [0, 3, 6], head: 8 }, docs: DOCS },
            flags: [{ at: "rows", text: "UPDATE every row: {split.days|days}", level: "warn" }],
          },
          {
            id: "read", label: "Read an old document", ref: TODAY,
            note: "Nothing was rewritten up front. When the code meets a document with only a name, it splits it as it reads; new documents pass through.",
            links: { "gate-rows": "idle", "docs-reader": "active" },
            flows: [{ link: "docs-reader", op: "read", rate: "rps", quiet: true }],
            cells: { rows: { text: OLD }, docs: { ...DOCS, lit: [0, 2], head: 0, jump: true } },
            tags: { gate2: "ALTER TABLE: fast", reader2: "Ada Li → Ada | Li" },
            chips: [{ id: "backfill", label: "Rows rewritten up front", metric: "split.none", format: "int" }],
          },
        ],
      },
      body: [
        "Your app now wants to greet users by their first name, so the name splits into first_name and last_name.",
        "On the left, the table gets the new columns, usually fast, but filling every row means rewriting it.",
        "On the right, new documents arrive split, and the reading code splits old ones as it meets them.",
        "Run the backfill, then drag the table to 100 million rows: you could equally fill it on read.",
      ],
      callout: { kind: "key", text: "Schema changes need not mean downtime; backfilling every row is the slow part on any database." },
      changed: [{ sign: "+", text: "Real rows and documents; a row-count slider and a backfill switch" }],
    }),
    step({
      id: "shapes",
      lesson: "4.4",
      name: "Many shapes",
      title: "When your data has no single shape",
      opLabels: { fail: "Rejected" },
      tag: "solution",
      show: ["partner", "gate", "table", "store", "reader"],
      camera: { focus: ["partner", "gate", "table"] },
      panes: [
        {
          label: "Schema-on-write",
          show: ["partner", "gate", "table"],
          links: { "p-gate": "warn", "gate-table": "idle" },
          flows: [{ link: "p-gate", op: "fail", rate: "rps" }],
          util: {},
          flags: [{ at: "gate", text: "Partner's new shape: rejected (example)", level: "bad" }],
        },
        {
          label: "Schema-on-read",
          show: ["partner", "store", "reader"],
          links: { "p-store": "active", "store-reader": "active" },
          flows: [{ link: "p-store", op: "write", rate: "rps" }, { link: "store-reader", op: "read", rate: "rps" }],
          util: {},
          tags: { reader: "one rule per shape" },
        },
      ],
      body: [
        "Schema-on-read helps when records really differ in shape, like the partner system's records on stage.",
        "When every profile should look the same, a schema records that shape and makes the database hold to it.",
        "Schemas aside, how a document is stored matters too.",
      ],
      callout: { kind: "key", text: "Use schema-on-read for varied data, and an explicit schema when records share one shape." },
      changed: [{ sign: "+", text: "Records in many shapes from a partner system" }],
    }),
  ],
};

export const schemaBlock: SceneBlock = {
  scene: schema,
  title: "Schema on write or on read",
  covers: ["4.2", "4.3", "4.4"],
  metrics: (rows: number) => ({ ...CH2_METRICS, ...splitMetrics(rows) }),
  source: "book",
  sourceNote: CH2_NOTE,
};
