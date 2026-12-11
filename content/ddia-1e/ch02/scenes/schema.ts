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
];

const links: Link[] = [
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
      show: [...WRITE, "store", "reader"],
      predict: {
        question: "A large relational table gets new name columns, and every row is filled in. Which part is likely to be slow?",
        options: [{ id: "alter", label: "Adding the columns" }, { id: "fill", label: "Filling every row" }, { id: "app", label: "Changing the app's code" }],
        answer: "fill",
        why: "ALTER TABLE is usually fast. Rewriting every row of a large table will probably take a long time, on any database.",
        ref: TODAY,
      },
      camera: { focus: WRITE },
      panes: [
        // The backfill: a cursor walks every row, one at a time. On read, only the old records (lit)
        // still hold a full name, and the reading code splits those as it meets them.
        onWrite({ tags: { table: "ALTER: fast" }, scan: { table: { mode: "loop", match: [0, 1, 2, 3] } }, flags: [{ at: "table", text: "UPDATE every row: slow", level: "warn" }] }),
        onRead({ scan: { store: { mode: "sweep", match: [0, 3] } }, tags: { store: "lit: old names", reader: "splits old names" } }),
      ],
      body: [
        "Your app now wants to greet users by their first name.",
        "With documents you start writing first_name and last_name, and add read-time code for old profiles.",
        "With tables you add the column, which is usually fast, but backfilling every row is slow on any database.",
        "So you can leave it empty and fill it on read, as documents do.",
      ],
      callout: { kind: "key", text: "Schema changes need not mean downtime; backfilling every row is the slow part on any database." },
      changed: [{ sign: "~", text: "One name column becomes two" }],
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
  metrics: () => CH2_METRICS,
  source: "book",
  sourceNote: CH2_NOTE,
};
