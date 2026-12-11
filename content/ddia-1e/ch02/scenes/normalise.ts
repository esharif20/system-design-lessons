// Scene "normalise" (S3; DDIA 1e, ch. 2, Many-to-One and Many-to-Many Relationships; lesson.md 2.5,
// 2.6, 2.7). Résumés point at one region by ID instead of copying its name; joins resolve the IDs,
// in the database or in the app; then new features link documents to each other.
import type { Entity, Link, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH2_METRICS, CH2_NOTE, step } from "./step";

const LINKS = { book: "ddia-1e", chapter: 2, section: "Many-to-One and Many-to-Many Relationships" };

// Three résumés in a row with the region beneath the middle one, so each arrow runs straight.
const entities: Entity[] = [
  { id: "r1", kind: "document", rows: 4, at: [0, 7.8], label: "Résumé A", priority: 3,
    explain: { line: "One person’s stored profile, like an online CV", why: ["It records details such as where the person is and has worked.", "As features grow, it starts to point at other records."], ref: LINKS } },
  { id: "r2", kind: "document", rows: 4, at: [4, 3.8], label: "Résumé B", priority: 3,
    explain: { line: "A second person’s profile in the same system", why: ["It names the same region as the other profiles.", "It shows how shared details repeat across many records."], ref: LINKS } },
  { id: "r3", kind: "document", rows: 4, at: [8, -0.2], label: "Résumé C", priority: 3,
    explain: { line: "A third profile sharing details with the others", why: ["It refers to things that other profiles also use.", "If a shared detail is copied, this copy can fall out of date."], ref: LINKS } },
  { id: "region", kind: "table", rows: 3, at: [8, 8.2], label: "regions", priority: 4,
    explain: { line: "One shared list of place names with IDs", why: ["Each region’s name is written once and given an ID number.", "Profiles point to the ID, so renaming happens in one place."], ref: LINKS } },
  // Step 2.5 draws readable cards: each résumé's name and region cell, and the regions table's
  // (id, name) row. The rename (Bombay to Mumbai) and the names are our example.
  { id: "ca", kind: "cells", variant: "column", cells: 2, scale: 1.7, at: [0, 7.8], label: "Résumé A", priority: 3,
    explain: { line: "One profile: a name and where the person lives", why: ["Its region cell holds either an ID or a copy of the name.", "Which one decides how much a rename must touch."], ref: LINKS } },
  { id: "cb", kind: "cells", variant: "column", cells: 2, scale: 1.7, at: [4, 3.8], label: "Résumé B", priority: 3,
    explain: { line: "A second profile in the same region", why: ["It names the same place as the others.", "With copied text, it holds its own copy to keep up to date."], ref: LINKS } },
  { id: "cc", kind: "cells", variant: "column", cells: 2, scale: 1.7, at: [8, -0.2], label: "Résumé C", priority: 3,
    explain: { line: "A third profile in the same region", why: ["It is the last copy a rename would reach.", "If the update stops before it, it keeps the old name."], ref: LINKS } },
  { id: "regtab", kind: "cells", variant: "page", cells: 2, scale: 1.7, at: [11, 11], label: "regions", priority: 4,
    explain: { line: "The one row that holds the region's name", why: ["Each region's name is written once, beside its ID.", "Profiles that store the ID all see a rename at once."], ref: LINKS } },
  // Step 2.6: where the join runs.
  { id: "app", kind: "app_server", at: [0, 0], label: "App", priority: 4,
    explain: { line: "Your program that asks the database for data", why: ["It requests user records and the regions they refer to.", "If the database cannot combine them, the app must do it."], ref: LINKS } },
  { id: "users", kind: "table", rows: 3, at: [4, 4.2], label: "users", priority: 3,
    explain: { line: "A table with one row per person", why: ["Each row stores a region ID rather than the region’s name.", "A join, which matches rows by ID, brings in the name."], ref: LINKS } },
  { id: "regions", kind: "table", rows: 2, at: [8.4, -0.2], label: "regions", priority: 3,
    explain: { line: "A table listing each region once", why: ["It turns a region ID into a readable name.", "Many users can share a single row here."], ref: LINKS } },
  // The same data in a document store, for the "join in the app" pane: documents, not tables.
  { id: "udocs", kind: "document", rows: 3, at: [4, 4], label: "user documents", priority: 3,
    explain: { line: "User records stored as separate documents", why: ["Each document holds a region ID, not the name itself.", "The app must then look that ID up elsewhere."], ref: LINKS } },
  { id: "rdocs", kind: "document", rows: 2, at: [8.4, -0.4], label: "region documents", priority: 3,
    explain: { line: "Region records stored as their own documents", why: ["The app fetches them to turn IDs into names.", "That second lookup does the job of a join."], ref: LINKS } },
  // Step 2.7: organisations become documents of their own.
  { id: "org", kind: "document", rows: 3, tone: "compute", at: [8.2, 8], label: "Organisation", priority: 4,
    explain: { line: "A company or school with its own record", why: ["Profiles point to it instead of just typing its name.", "This lets it carry its own page and details."], ref: LINKS } },
];

const card = (name: string, region: string, mark: { lit?: boolean; bad?: boolean } = {}) =>
  ({ text: [name, region], ...(mark.lit ? { lit: [1] } : {}), ...(mark.bad ? { bad: [1] } : {}) });
const BY_ID = { ca: card("Ada", "in:22"), cb: card("Bo", "in:22"), cc: card("Cy", "in:22") };
const ID_LINKS = { "ca-reg": "active", "cb-reg": "active", "cc-reg": "active" } as const;

const links: Link[] = [
  { id: "ca-reg", from: "ca", to: "regtab", ops: ["read"] },
  { id: "cb-reg", from: "cb", to: "regtab", ops: ["read"], bend: "direct" },
  { id: "cc-reg", from: "cc", to: "regtab", ops: ["read"] },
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
      title: "Where does the region's name live?",
      tag: "problem",
      show: ["ca", "cb", "cc", "regtab"],
      links: ID_LINKS,
      cells: { ...BY_ID, regtab: { text: ["in:22", "Bombay"] } },
      chips: [{ id: "writes", label: "Writes to rename it", metric: "writes.byId", format: "int" }],
      predict: {
        question: "A region is renamed. Each résumé stores its ID. How many places need writing?",
        options: [{ id: "one", label: "One" }, { id: "each", label: "One for every résumé" }, { id: "none", label: "None at all" }],
        answer: "one",
        why: "The name is stored in one place and the résumés only refer to its ID, so the one record changes.",
        ref: LINKS,
      },
      camera: { focus: ["ca", "cb", "cc", "regtab"] },
      whatIf: {
        label: "Rename Bombay to Mumbai",
        base: "Before",
        options: [
          {
            id: "byid", label: "Rename, with IDs", ref: LINKS,
            note: "One row changes. Every profile stores in:22, so all three show Mumbai at once.",
            links: ID_LINKS,
            cells: { ...BY_ID, regtab: { text: ["in:22", "Mumbai"], lit: [1] } },
            tags: { regtab: "1 write" },
          },
          {
            id: "copied", label: "Rename, copied text", ref: LINKS,
            note: "Each profile holds its own copy of the name, so the rename is one write per profile: three here, millions in a real network.",
            show: ["ca", "cb", "cc"],
            links: {},
            cells: { ca: card("Ada", "Mumbai", { lit: true }), cb: card("Bo", "Mumbai", { lit: true }), cc: card("Cy", "Mumbai", { lit: true }) },
            chips: [{ id: "writes", label: "Writes to rename it", metric: "writes.copies", format: "int", level: "warn" }],
          },
          {
            id: "crash", label: "Copied text, crash midway", ours: true,
            note: "The update stops after two writes. Résumé C still says Bombay: the copies now disagree, and nothing says which is right.",
            show: ["ca", "cb", "cc"],
            links: {},
            cells: { ca: card("Ada", "Mumbai", { lit: true }), cb: card("Bo", "Mumbai", { lit: true }), cc: card("Cy", "Bombay", { bad: true }) },
            flags: [{ at: "cc", text: "Stale copy", level: "bad" }],
            chips: [{ id: "writes", label: "Writes done before the crash (of 3)", metric: "writes.copied", format: "int", level: "bad" }],
          },
        ],
      },
      body: [
        "Each profile stores region_id in:22, not the word \"Bombay\"; the word lives once, in regions.",
        "Rename the city both ways, then crash the copied-text update midway and watch Résumé C.",
        "Nobody reads the ID, so nothing ever forces it to change.",
        "Removing duplicates like this is **normalisation**.",
      ],
      callout: { kind: "key", text: "Store human-meaningful text once and refer to it by ID, so a change is one write, not many." },
      changed: [{ sign: "+", text: "Readable profile cards and a regions row; a rename by ID, by copies, or cut short by a crash" }],
    }),
    step({
      id: "joins",
      lesson: "2.6",
      name: "Joins",
      title: "Who does the join?",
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
        "Many profiles point at one region: a **many-to-one relationship**.",
        "In the Join in the database view, a relational database joins these as a matter of course.",
        "When the book was written, many document stores joined badly or not at all, so your app had to, as in Join in the app.",
        "And your app's data is about to get more connected.",
      ],
      callout: { kind: "watch", text: "Without joins in the database, the join work moves into application code." },
      changed: [{ sign: "~", text: "The join moves from the database to your app" }],
    }),
    step({
      id: "connected",
      lesson: "2.7",
      name: "More links",
      title: "Your profiles start linking to each other",
      opLabels: { read: "Follow ID" },
      tag: "problem",
      show: ["r1", "r3", "org"],
      highlight: ["r1", "r3", "org"],
      links: { "r1-org": "active", "r3-org": "active", "r1-r3": "active" },
      flows: [{ link: "r1-org", op: "read", rate: "rps" }, { link: "r3-org", op: "read", rate: "rps" }, { link: "r1-r3", op: "read", rate: "rps" }],
      linkTags: { "r1-r3": "recommends" },
      tags: { org: "own page, logo" },
      chips: [{ id: "writes", label: "Writes to rename it (example)", metric: "writes.byId", format: "int" }],
      whatIf: {
        label: "How a résumé names its organisation",
        base: "Refer by ID",
        options: [{
          id: "copy",
          label: "Copy the name in",
          note: "Copy the organisation's name into each résumé and a rename has to reach every copy: {writes.copied} writes here instead of {writes.byId} (example counts), with the risk that one copy is missed.",
          show: ["r1", "r3"],
          highlight: ["r1", "r3"],
          links: {},
          flows: [],
          linkTags: {},
          tags: { r1: "name copied", r3: "name copied" },
          flags: [{ at: "r3", text: "A second write (example)", level: "warn" }],
          chips: [{ id: "writes", label: "Writes to rename it (example)", metric: "writes.copied", format: "int" }],
          ref: LINKS,
        }],
      },
      camera: { focus: ["r1", "r3", "org"] },
      body: [
        "Your first version fits neatly into one document per profile.",
        "Then features arrive: organisations get their own pages, and users recommend each other.",
        "Each new link reaches outside one document, and links across documents need joins.",
        "Databases met this same problem once before, in the 1960s.",
      ],
      callout: { kind: "key", text: "Data tends to become more interconnected as an app grows, so plan for **many-to-many** relationships." },
      changed: [{ sign: "+", text: "New boxes, with links reaching across documents" }],
    }),
  ],
};

export const normaliseBlock: SceneBlock = {
  scene: normalise,
  title: "IDs, joins and growing links",
  covers: ["2.5", "2.6", "2.7"],
  // Writes to rename one organisation that two résumés mention: our example counts.
  metrics: () => ({ ...CH2_METRICS, "writes.byId": 1, "writes.copied": 2, "writes.copies": 3 }),
  source: "book",
  sourceNote: CH2_NOTE,
};
