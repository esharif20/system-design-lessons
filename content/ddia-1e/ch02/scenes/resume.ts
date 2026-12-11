// Scene "resume" (S2; DDIA 1e, ch. 2, The Object-Relational Mismatch and Relational Versus Document
// Databases Today; lesson.md 2.3, 2.4, 4.1, 4.5). The book's résumé (Bill Gates's LinkedIn profile)
// shredded into tables, then held as one JSON document; then what a document costs.
import type { Entity, Link, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH2_METRICS, CH2_NOTE, step } from "./step";

const MANY = { book: "ddia-1e", chapter: 2, section: "Many-to-One and Many-to-Many Relationships" };
const TODAY = { book: "ddia-1e", chapter: 2, section: "Relational Versus Document Databases Today" };
const MISMATCH = { book: "ddia-1e", chapter: 2, section: "The Object-Relational Mismatch" };

// App code at the top; the users table under it; one-to-many tables in a row beneath (Figure 2-1).
const entities: Entity[] = [
  { id: "app", kind: "app_server", at: [0, 0], label: "App objects", priority: 4,
    explain: { line: "Your program’s code and the objects it handles", why: ["It works with a profile as one nested thing.", "It must translate that to and from whatever the database stores."], ref: MISMATCH } },
  { id: "users", kind: "table", rows: 2, at: [3.8, 4], label: "users", priority: 4,
    explain: { line: "A table holding one row of basics per person", why: ["It keeps the single-value details, such as a name.", "Other tables point back to this row using its ID."], ref: MISMATCH } },
  { id: "positions", kind: "table", rows: 3, at: [4.4, 11.8], label: "positions", priority: 3,
    explain: { line: "A table of the jobs people have held", why: ["One person can have many jobs, so each gets a row.", "Each row carries a user ID saying whose it is."], ref: MISMATCH } },
  { id: "education", kind: "table", rows: 2, at: [8, 8.2], label: "education", priority: 3,
    explain: { line: "A table of the places people studied", why: ["People often have more than one school in their past.", "Each is a separate row that points back to the user."], ref: MISMATCH } },
  { id: "contact", kind: "table", rows: 2, at: [11.6, 4.6], label: "contact_info", priority: 3,
    explain: { line: "A table of ways to reach each person", why: ["A person may list several, so they live in separate rows.", "Rebuilding the full profile means fetching these too."], ref: MISMATCH } },
  // Example 2-1: the same profile as one JSON document, where the users table stood.
  { id: "doc", kind: "document", rows: 6, scale: 1.3, at: [3.7, 3.5], label: "Résumé (JSON)", priority: 4,
    explain: { line: "The whole profile kept as one JSON document", why: ["JSON is a text format that nests lists and fields.", "Reading the profile is one fetch, with no tables to combine."], ref: MISMATCH } },
  { id: "org", kind: "document", rows: 3, at: [7.6, 0.2], label: "Organisation", priority: 3,
    explain: { line: "A separate record for a company or school", why: ["Many profiles can refer to the same one.", "Following that link takes an extra lookup by the app."], ref: MANY } },
];

const links: Link[] = [
  { id: "a-u", from: "app", to: "users", ops: ["read"], bend: "direct" },
  // Foreign keys point from each one-to-many row back to its user, as in Figure 2-1.
  { id: "u-p", from: "positions", to: "users", ops: ["read"] },
  { id: "u-e", from: "education", to: "users", ops: ["read"], bend: "direct" },
  { id: "u-c", from: "contact", to: "users", ops: ["read"] },
  { id: "a-doc", from: "app", to: "doc", ops: ["read", "write"], bend: "direct" },
  { id: "a-org", from: "app", to: "org", ops: ["read"] },
];

const TABLES = ["app", "users", "positions", "education", "contact"];
const TABLE_LINKS = { "a-u": "active", "u-p": "active", "u-e": "active", "u-c": "active" } as const;

export const resume: SceneSpec = {
  id: "resume",
  title: "One résumé, two models",
  entities,
  links,
  legend: ["read", "write"],
  steps: [
    step({
      id: "shred",
      lesson: "2.3",
      name: "Shredded",
      title: "Your profile, shredded into tables",
      tag: "problem",
      show: TABLES,
      links: { ...TABLE_LINKS },
      linkTags: { "a-u": "ORM" },
      tags: { users: "user_id 251", positions: "user_id 251", education: "user_id 251", contact: "user_id 251" },
      camera: { focus: TABLES, phoneFocus: ["app", "users", "education"] },
      body: [
        "Take one profile, the book's résumé: a name, several jobs, several schools and contact details.",
        "In tables it is split into rows across several tables, which is **shredding**.",
        "That gap between your object and the tables is the **impedance mismatch**; ORM frameworks shrink the boilerplate without closing it.",
        "Is there a shape that matches the object?",
      ],
      callout: { kind: "key", text: "Object code and relational tables do not line up, so some translation is always needed." },
      changed: [{ sign: "+", text: "Four tables, each row tagged with user_id 251" }],
    }),
    step({
      id: "document",
      lesson: "2.4",
      name: "One document",
      title: "The same profile as one document",
      opLabels: { read: "Query" },
      tag: "solution",
      show: [...TABLES, "doc"],
      links: { ...TABLE_LINKS, "a-doc": "active" },
      chips: [
        { id: "qt", label: "Queries, tables (example)", metric: "queries.tables", format: "int", level: "warn" },
        { id: "qd", label: "Queries, document", metric: "queries.doc", format: "int", level: "ok" },
      ],
      camera: { focus: [...TABLES, "doc"] },
      panes: [
        {
          label: "Tables",
          show: TABLES,
          links: { ...TABLE_LINKS },
          flows: (["a-u", "u-p", "u-e", "u-c"] as const).map((link) => ({ link, op: "read" as const, rate: "rps" })),
          util: {},
        },
        {
          label: "Document",
          show: ["app", "doc"],
          links: { "a-doc": "active" },
          flows: [{ link: "a-doc", op: "read", rate: "rps" }],
          util: {},
          rows: { doc: 8 },
          tags: { doc: "nested tree" },
        },
      ],
      body: [
        "Your profile is mostly self-contained, so store it as one JSON document instead.",
        "The Document view fetches it in one query; the Tables view needs a query per table, or a join across them all.",
        "The nesting shows the one-to-many tree at a glance.",
        "But the region points outside the profile, so how should you store it?",
      ],
      callout: { kind: "key", text: "For self-contained, tree-shaped data, the **document model** gives better locality: one read instead of many." },
      changed: [{ sign: "~", text: "Four tables fold into one document" }],
    }),
    step({
      id: "simpler",
      lesson: "4.1",
      name: "Simpler code?",
      title: "Which gives your app simpler code?",
      opLabels: { read: "Query" },
      tag: "insight",
      show: ["app", "doc", "org"],
      links: { "a-doc": "active", "a-org": "active" },
      highlight: ["org"],
      camera: { focus: ["app", "doc", "org"] },
      // Both sides of "neither wins": the tree is one read; a many-to-many reference costs the app a
      // second query and the join.
      panes: [
        {
          label: "A tree: one read",
          show: ["app", "doc"],
          links: { "a-doc": "active" },
          flows: [{ link: "a-doc", op: "read", rate: "rps" }],
          util: {},
          tags: { doc: "loaded whole" },
        },
        {
          label: "Many-to-many: join in the app",
          show: ["app", "doc", "org"],
          links: { "a-doc": "active", "a-org": "active" },
          flows: [{ link: "a-doc", op: "read", rate: "rps" }, { link: "a-org", op: "read", rate: "rps" }],
          util: {},
          linkTags: { "a-org": "2nd query" },
          tags: { app: "joins by hand" },
          highlight: ["org"],
        },
      ],
      body: [
        "If your profile is a tree loaded all at once, documents keep code simple, and shredding it makes the schema clumsy.",
        "But organisation pages need many-to-many links, so you either keep copies consistent yourself or join in the app, usually slower.",
        "Neither model wins in general.",
        "And what about the schema documents supposedly don't have?",
      ],
      callout: { kind: "key", text: "The relationships in your data decide which model gives simpler code." },
      changed: [{ sign: "+", text: "An organisation box the profile must link to" }],
    }),
    step({
      id: "locality",
      lesson: "4.5",
      name: "Locality",
      title: "One fetch for a whole profile, at a price",
      opLabels: { read: "Load", write: "Rewrite" },
      tag: "insight",
      show: ["app", "doc"],
      links: { "a-doc": "active" },
      // Two panes, both ways the one continuous document cuts: a render reads every line in one
      // fetch; a one-field edit (the lit line) still rewrites every line.
      panes: [
        {
          label: "Render the profile: one fetch",
          show: ["app", "doc"],
          links: { "a-doc": "active" },
          flows: [{ link: "a-doc", op: "read", rate: "rps" }],
          util: {},
          rows: { doc: 8 },
          scan: { doc: { mode: "loop", match: [] } },
          tags: { doc: "read in full" },
        },
        {
          label: "Change one field: rewrite it all",
          show: ["app", "doc"],
          links: { "a-doc": "active" },
          flows: [{ link: "a-doc", op: "write", rate: "rps" }],
          util: {},
          rows: { doc: 8 },
          scan: { doc: { mode: "loop", match: [3] } },
          tags: { doc: "all rewritten" },
        },
      ],
      predict: {
        question: "You change one field of a large stored document. What does the database usually rewrite?",
        options: [{ id: "field", label: "Only that field" }, { id: "doc", label: "The whole document" }, { id: "none", label: "Nothing until it is read" }],
        answer: "doc",
        why: "A document is usually stored as one continuous string, so an update typically rewrites all of it.",
        ref: TODAY,
      },
      camera: { focus: ["app", "doc"] },
      body: [
        "Your profile is saved as one continuous string, so rendering it takes one fetch: **data locality**.",
        "That only pays when you need most of the document.",
        "In the Change one field view, the database usually reads and rewrites the whole thing for one small edit.",
        "Are the two models picking up each other's strengths?",
      ],
      callout: { kind: "watch", text: "Keep documents small and avoid writes that grow them." },
      changed: [{ sign: "+", text: "Two views: a whole-profile render and a one-field edit" }],
    }),
  ],
};

export const resumeBlock: SceneBlock = {
  scene: resume,
  title: "The résumé example",
  covers: ["2.3", "2.4", "4.1", "4.5"],
  featured: true,
  // The four of Figure 2-1's six tables that hold the résumé's own rows, one query each by user_id;
  // the document needs one query.
  metrics: () => ({ ...CH2_METRICS, "queries.tables": 4, "queries.doc": 1 }),
  source: "book",
  sourceNote: CH2_NOTE,
};
