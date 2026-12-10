// Scene "normalise" (S3; DDIA 1e, ch. 2, Many-to-One and Many-to-Many Relationships; lesson.md 2.5,
// 2.6, 2.7). Résumés point at one region by ID instead of copying its name; joins resolve the IDs,
// in the database or in the app; then new features link documents to each other.
import type { Entity, Link, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH2_METRICS, CH2_NOTE, step } from "./step";

// Three résumés in a row with the region beneath the middle one, so each arrow runs straight.
const entities: Entity[] = [
  { id: "r1", kind: "document", rows: 4, at: [0, 7.8], label: "Résumé A", priority: 3 },
  { id: "r2", kind: "document", rows: 4, at: [4, 3.8], label: "Résumé B", priority: 3 },
  { id: "r3", kind: "document", rows: 4, at: [8, -0.2], label: "Résumé C", priority: 3 },
  { id: "region", kind: "table", rows: 3, at: [8, 8.2], label: "regions", priority: 4 },
  // Step 2.6: where the join runs.
  { id: "app", kind: "app_server", at: [0, 0], label: "App", priority: 4 },
  { id: "users", kind: "table", rows: 3, at: [4, 4.2], label: "users", priority: 3 },
  { id: "regions", kind: "table", rows: 2, at: [8.4, -0.2], label: "regions", priority: 3 },
  // The same data in a document store, for the "join in the app" pane: documents, not tables.
  { id: "udocs", kind: "document", rows: 3, at: [4, 4], label: "user documents", priority: 3 },
  { id: "rdocs", kind: "document", rows: 2, at: [8.4, -0.4], label: "region documents", priority: 3 },
  // Step 2.7: organisations become documents of their own.
  { id: "org", kind: "document", rows: 3, tone: "compute", at: [8.2, 8], label: "Organisation", priority: 4 },
];

const links: Link[] = [
  { id: "r1-region", from: "r1", to: "region", ops: ["read"] },
  { id: "r2-region", from: "r2", to: "region", ops: ["read"], bend: "direct" },
  { id: "r3-region", from: "r3", to: "region", ops: ["read"] },
  { id: "a-users", from: "app", to: "users", ops: ["read"], bend: "direct" },
  { id: "users-regions", from: "users", to: "regions", ops: ["read"], bend: "direct" },
  { id: "a-regions", from: "app", to: "regions", ops: ["read"] },
  { id: "a-udocs", from: "app", to: "udocs", ops: ["read"], bend: "direct" },
  { id: "a-rdocs", from: "app", to: "rdocs", ops: ["read"] },
  { id: "r1-org", from: "r1", to: "org", ops: ["read"] },
  { id: "r3-org", from: "r3", to: "org", ops: ["read"] },
  { id: "r1-r3", from: "r1", to: "r3", ops: ["read"], bend: "direct" },
];

const CARDS = ["r1", "r2", "r3"];

export const normalise: SceneSpec = {
  id: "normalise",
  title: "IDs, joins and growing links",
  entities,
  links,
  legend: ["read", "write"],
  steps: [
    step({
      id: "ids",
      lesson: "2.5",
      name: "IDs or text",
      title: "IDs or text?",
      tag: "problem",
      show: [...CARDS, "region"],
      links: { "r1-region": "active", "r2-region": "active", "r3-region": "active" },
      camera: { focus: [...CARDS, "region"] },
      panes: [
        {
          label: "Store an ID",
          show: [...CARDS, "region"],
          links: { "r1-region": "active", "r2-region": "active", "r3-region": "active" },
          flows: [],
          util: {},
          tags: { region: "us:91, renamed" },
          highlight: ["region"],
        },
        {
          label: "Copy the text",
          show: CARDS,
          links: {},
          flows: [],
          util: {},
          tags: { r1: "Seattle (copy)", r2: "Seattle (copy)" },
          flags: [{ at: "r3", text: "Stale copy", level: "bad" }],
        },
      ],
      body: [
        "The résumé stores region_id, not the words \"Greater Seattle Area\".",
        "The words live in one place and everything else points at them.",
        "Because people never read the ID, nothing ever forces it to change. Removing duplicates like this is normalisation.",
      ],
      callout: { kind: "key", text: "Store human-meaningful text once and refer to it by ID, so a change is one write, not many." },
      changed: [{ sign: "+", text: "A regions table every résumé points at" }],
    }),
    step({
      id: "joins",
      lesson: "2.6",
      name: "Joins",
      title: "Many-to-one relationships need joins",
      opLabels: { read: "Lookup" },
      tag: "insight",
      show: ["app", "users", "regions"],
      links: { "a-users": "active", "users-regions": "active" },
      camera: { focus: ["app", "users", "regions"] },
      panes: [
        {
          label: "Join in the database",
          show: ["app", "users", "regions"],
          links: { "a-users": "active", "users-regions": "active" },
          flows: [{ link: "a-users", op: "read", rate: "rps" }, { link: "users-regions", op: "read", rate: "rps" }],
          util: {},
          linkTags: { "users-regions": "join" },
        },
        {
          label: "Join in the app",
          show: ["app", "udocs", "rdocs"],
          links: { "a-udocs": "active", "a-rdocs": "active" },
          flows: [{ link: "a-udocs", op: "read", rate: "rps" }, { link: "a-rdocs", op: "read", rate: "rps" }],
          util: {},
          linkTags: { "a-rdocs": "2nd query" },
          tags: { app: "matches the IDs" },
        },
      ],
      body: [
        "Normalising creates a many-to-one relationship: many people live in one region.",
        "Relational databases resolve these with joins as a matter of course.",
        "When the book was written, many document stores joined badly or not at all, so the app joined instead.",
      ],
      callout: { kind: "watch", text: "Without joins in the database, the join work moves into application code." },
      changed: [{ sign: "~", text: "The join moves from the database to the app" }],
    }),
    step({
      id: "connected",
      lesson: "2.7",
      name: "More links",
      title: "Data grows more connected",
      opLabels: { read: "Follow ID" },
      tag: "problem",
      show: ["r1", "r3", "org"],
      highlight: ["r1", "r3", "org"],
      links: { "r1-org": "active", "r3-org": "active", "r1-r3": "active" },
      flows: [{ link: "r1-org", op: "read", rate: "rps" }, { link: "r3-org", op: "read", rate: "rps" }, { link: "r1-r3", op: "read", rate: "rps" }],
      linkTags: { "r1-r3": "recommends" },
      tags: { org: "own page, logo" },
      camera: { focus: ["r1", "r3", "org"] },
      body: [
        "A first version may fit neatly into separate documents.",
        "Then features arrive: organisations get their own pages, and users recommend each other.",
        "Each new link is a reference across documents, and references need joins.",
      ],
      callout: { kind: "key", text: "Data tends to become more interconnected as an app grows, so plan for many-to-many relationships." },
      changed: [{ sign: "+", text: "An organisation page and a recommendation, linking documents" }],
    }),
  ],
};

export const normaliseBlock: SceneBlock = {
  scene: normalise,
  title: "IDs, joins and growing links",
  covers: ["2.5", "2.6", "2.7"],
  metrics: () => CH2_METRICS,
  source: "book",
  sourceNote: CH2_NOTE,
};
