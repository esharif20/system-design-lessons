// Scene "history" (S4; DDIA 1e, ch. 2, Relational Model Versus Document Model, Are Document
// Databases Repeating History? and Summary; lesson.md 2.1, 2.2, 3.1-3.4, 4.6, 7.1). The models laid
// along a timeline that reads left to right: IMS, the network model, relational, then NoSQL forking
// into documents and graphs.
import type { Entity, Link, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH2_METRICS, CH2_NOTE, step } from "./step";

const REL = { book: "ddia-1e", chapter: 2, section: "Relational Model Versus Document Model" };
const NOSQL = { book: "ddia-1e", chapter: 2, section: "The Birth of NoSQL" };
const PAST = { book: "ddia-1e", chapter: 2, section: "Are Document Databases Repeating History?" };
const SUMMARY = { book: "ddia-1e", chapter: 2, section: "Summary" };

const entities: Entity[] = [
  // The timeline, one screen row: each era 3.6 cells right of the last.
  { id: "ims", kind: "document", tone: "async", rows: 6, at: [0, -0.2], label: "IMS (hierarchical)", priority: 4,
    explain: { line: "IBM’s early database that stored data as trees", why: ["Each record sat inside exactly one parent record.", "It shows the same limits that nested documents can meet today."], ref: PAST } },
  { id: "net", kind: "vertex", tone: "async", variant: "graph", scale: 1.25, at: [3.8, -3.4], label: "Network model", priority: 3,
    explain: { line: "An older model where records link by pointers", why: ["A record could have several parents, unlike in a tree.", "Programs had to follow stored links by hand to reach data."], ref: PAST } },
  { id: "rel", kind: "table", rows: 4, at: [7, -7.2], label: "Relational", priority: 4,
    explain: { line: "Data stored as tables of rows and columns", why: ["You ask for rows by what they contain, not where they sit.", "It became the common choice that newer models are compared against."], ref: REL } },
  // NoSQL forks two ways from the relational era.
  { id: "docdb", kind: "document", rows: 5, at: [12.6, -7.4], label: "Document stores", priority: 4,
    explain: { line: "Newer databases that store whole documents", why: ["A document is a nested record, often written as JSON text.", "They offer flexible shapes and keep related data together."], ref: SUMMARY } },
  { id: "graphdb", kind: "vertex", variant: "graph", scale: 1.25, at: [7.4, -12.4], label: "Graph stores", priority: 4,
    explain: { line: "Newer databases built around things and links", why: ["They store items and the relationships between them directly.", "They suit data where connections matter as much as the items."], ref: SUMMARY } },
  // Step 2.2: one app using each store for the work it suits (polyglot persistence).
  { id: "papp", kind: "app_server", at: [3.4, -10.2], label: "Your app", priority: 4,
    explain: { line: "An application that uses several kinds of database", why: ["It picks a different store for each kind of work.", "Using several together is called polyglot persistence."], ref: NOSQL } },
  // Step 3.1: an IMS tree, every record under exactly one parent.
  { id: "c1", kind: "document", tone: "async", rows: 3, scale: 0.85, at: [0.15, 5.18], label: "Child record", priority: 2,
    explain: { line: "A record stored beneath one parent", why: ["You reach it by going through its parent.", "This nesting suits one-to-many data, such as a person’s jobs."], ref: PAST } },
  { id: "c2", kind: "document", tone: "async", rows: 3, scale: 0.85, at: [5.35, -0.02], label: "Child record", priority: 2,
    explain: { line: "A second record lower down the tree", why: ["It belongs to a single parent in this model.", "If another parent needs it too, the data gets copied."], ref: PAST } },
  // A second parent that wants the same child: the tree has no way to say so.
  { id: "ims2", kind: "document", tone: "async", rows: 4, at: [1.2, -4.9], label: "Another parent", priority: 3,
    explain: { line: "A second parent wanting the same child record", why: ["A tree cannot let two parents share one child.", "This is the many-to-many problem that trees handle badly."], ref: PAST } },
  // Step 3.2: CODASYL records joined by stored pointers; one record has two parents.
  { id: "n1", kind: "vertex", tone: "async", at: [3.8, -3.4], label: "Root", priority: 3,
    explain: { line: "The starting record for following the links", why: ["Programs began here and walked from record to record.", "The route taken to a record was called its access path."], ref: PAST } },
  { id: "n2", kind: "vertex", tone: "async", variant: "person", at: [7.8, -3.4], label: "Resident", priority: 2,
    explain: { line: "A record on one route from the root", why: ["It stores pointers, which say where related records are.", "You pass through it to reach what lies beyond."], ref: PAST } },
  { id: "n3", kind: "vertex", tone: "async", variant: "person", at: [3.8, 0.6], label: "Resident", priority: 2,
    explain: { line: "Another record on a second route", why: ["It links to the same record the other route reaches.", "So there is more than one path to the same data."], ref: PAST } },
  { id: "n4", kind: "vertex", tone: "async", variant: "place", at: [7.8, 0.6], label: "Seattle area", priority: 3,
    explain: { line: "A record shared by two parents", why: ["Both resident records point to it, so it is not copied.", "The network model could express this, unlike a tree."], ref: PAST } },
  // Step 3.3: the optimiser picks the access path; a new index changes only its route.
  { id: "query", kind: "code", rows: 2, at: [-1.9, -15.8], label: "SQL query", priority: 3,
    explain: { line: "A request saying which data you want", why: ["SQL is the common language for asking relational databases.", "It does not say which route to take to find the rows."], ref: PAST } },
  { id: "opt", kind: "load_balancer", variant: "router", at: [2, -12.2], label: "Query optimiser", priority: 4,
    explain: { line: "The database part that picks how to run queries", why: ["It chooses which indexes to use and in what order.", "Programmers no longer have to plan access paths themselves."], ref: PAST } },
  { id: "idx", kind: "table", tone: "async", rows: 2, at: [8, -12.2], label: "New index", priority: 3,
    explain: { line: "A lookup shortcut added to speed up searches", why: ["An index works like the one at the back of a book.", "The optimiser can start using it without any query changing."], ref: PAST } },
  // Step 7.1 retells the arc as a column: the tree, then tables, then the fork.
  { id: "a-ims", kind: "document", tone: "async", rows: 6, at: [20, 19.8], label: "Hierarchical", priority: 4,
    explain: { line: "The early approach of one big tree", why: ["It nested records inside each other.", "Its trouble with shared data led to the relational model."], ref: SUMMARY } },
  { id: "a-rel", kind: "table", rows: 4, at: [24, 24.2], label: "Relational", priority: 4,
    explain: { line: "Tables of rows that can refer to each other", why: ["It handled the links that a tree could not.", "Later models branched off to suit data it fitted awkwardly."], ref: SUMMARY } },
  { id: "a-doc", kind: "document", rows: 5, at: [24.8, 31.8], label: "Document", priority: 4,
    explain: { line: "The branch for self-contained nested records", why: ["It keeps related data together in one document.", "It suits cases with few links between documents."], ref: SUMMARY } },
  { id: "a-graph", kind: "vertex", variant: "graph", scale: 1.25, at: [32.2, 25], label: "Graph", priority: 4,
    explain: { line: "The branch for heavily connected data", why: ["It stores things and the links between them.", "It suits cases where anything may relate to anything."], ref: SUMMARY } },
];

const links: Link[] = [
  { id: "c-ims-1", from: "ims", to: "c1", ops: ["read"] },
  { id: "c-ims-2", from: "ims", to: "c2", ops: ["read"] },
  { id: "c-ims2-2", from: "ims2", to: "c2", ops: ["read"], bend: "direct" },
  // Step 2.1: the network model followed IMS; relational was its rival, so no arrow joins those two.
  { id: "era-1", from: "ims", to: "net", ops: ["read"], bend: "direct" },
  { id: "n1-n2", from: "n1", to: "n2", ops: ["read"] },
  { id: "n1-n3", from: "n1", to: "n3", ops: ["read"] },
  { id: "n2-n4", from: "n2", to: "n4", ops: ["read"] },
  { id: "n3-n4", from: "n3", to: "n4", ops: ["read"] },
  { id: "q-opt", from: "query", to: "opt", ops: ["read"], bend: "direct" },
  { id: "opt-rel", from: "opt", to: "rel", ops: ["read"], bend: "direct" },
  { id: "opt-idx", from: "opt", to: "idx", ops: ["read"] },
  { id: "idx-rel", from: "idx", to: "rel", ops: ["read"] },
  { id: "ims-rel", from: "a-ims", to: "a-rel", ops: ["write"], bend: "direct" },
  { id: "a-rel-doc", from: "a-rel", to: "a-doc", ops: ["write"] },
  { id: "a-rel-graph", from: "a-rel", to: "a-graph", ops: ["write"] },
  // Converging (4.6) runs both ways: JSON into relational, joins into document stores.
  { id: "rel-doc", from: "rel", to: "docdb", ops: ["write"], offset: 0.35 },
  { id: "doc-rel", from: "docdb", to: "rel", ops: ["write"], offset: -0.35 },
  // Step 3.4: document stores take nesting from IMS and references from relational.
  { id: "ims-doc", from: "ims", to: "docdb", ops: ["write"], bend: "direct" },
  { id: "rel-graph", from: "rel", to: "graphdb", ops: ["write"] },
  { id: "p-rel", from: "papp", to: "rel", ops: ["read"], bend: "direct" },
  { id: "p-doc", from: "papp", to: "docdb", ops: ["read"], bend: "direct" },
  { id: "p-graph", from: "papp", to: "graphdb", ops: ["read"], bend: "direct" },
];

const ERAS = ["ims", "net", "rel"];
const FORK = ["rel", "docdb", "graphdb"];
const TREE = ["ims", "c1", "c2"];
const WEB = ["n1", "n2", "n3", "n4"];
const PLAN = ["query", "opt", "idx", "rel"];
const ARC = ["a-ims", "a-rel", "a-doc", "a-graph"];

export const history: SceneSpec = {
  id: "history",
  title: "A short history of data models",
  entities,
  links,
  legend: ["read", "write"],
  steps: [
    step({
      id: "codd",
      lesson: "2.1",
      name: "Relational",
      title: "Tables: the model that has led for decades",
      tag: "setup",
      show: ERAS,
      // The arrow reads "then", with no packets. Relational's rows are lit all at once, reached by
      // what they hold, not by a stored path.
      links: { "era-1": "active" },
      scan: { rel: { mode: "sweep", match: [0, 1, 2, 3] } },
      tags: { ims: "1968: one tree", net: "1970s: pointers", rel: "1970: rival, rows" },
      highlight: ["rel"],
      camera: { focus: ERAS },
      body: [
        "The obvious choice is the **relational model**, which Edgar Codd proposed in 1970: tables holding unordered rows.",
        "Sceptics doubted it could run fast, yet by the mid-1980s it ruled structured data.",
        "When the book was written it had led for 25 to 30 years. So why look anywhere else?",
      ],
      callout: { kind: "key", text: "The relational model hid storage details behind a clean interface, and it generalised far beyond its first use." },
      changed: [{ sign: "+", text: "A timeline of models, relational in the lead" }],
    }),
    step({
      id: "nosql",
      lesson: "2.2",
      name: "NoSQL",
      title: "NoSQL: other stores beside the tables",
      opLabels: { read: "Query" },
      tag: "setup",
      // Peers, not a pipeline: one app reads each store for the work it suits.
      show: ["papp", ...FORK],
      links: { "p-rel": "active", "p-doc": "active", "p-graph": "active" },
      flows: (["p-rel", "p-doc", "p-graph"] as const).map((link) => ({ link, op: "read" as const, rate: "rps" })),
      tags: { docdb: "#NoSQL, 2009", graphdb: "#NoSQL, 2009" },
      highlight: ["docdb", "graphdb"],
      camera: { focus: ["papp", ...FORK] },
      body: [
        "By the 2010s, relational databases faced a new rival movement.",
        "**NoSQL** began in 2009 as the Twitter hashtag of a meetup on databases that were open source, distributed and non-relational; it names no technology.",
        "Your app could use several kinds of store at once, each picked for its job.",
        "But first: why might tables fit your profiles badly?",
      ],
      callout: { kind: "key", text: "NoSQL is a movement with several motives, and **polyglot persistence** is the likely outcome." },
      changed: [{ sign: "+", text: "Non-relational stores beside the relational one, all used by one app" }],
    }),
    step({
      id: "ims",
      lesson: "3.1",
      name: "IMS",
      title: "Your problem in 1968: IMS's trees",
      opLabels: { read: "Record lookup" },
      tag: "problem",
      show: [...TREE, "ims2"],
      links: { "c-ims-1": "active", "c-ims-2": "active", "c-ims2-2": "cut" },
      flows: [{ link: "c-ims-1", op: "read", rate: "rps" }, { link: "c-ims-2", op: "read", rate: "rps" }],
      tags: { ims: "one parent each" },
      flags: [{ at: "c2", text: "2nd parent: copy it", level: "bad" }],
      chips: [{ id: "updates", label: "Records to update (example)", metric: "updates.copied", format: "int" }],
      whatIf: {
        label: "A child that two parents need",
        base: "Copy it (IMS)",
        options: [{
          id: "reference",
          label: "Refer to one record",
          note: "Let both parents refer to one shared record by its ID, as relational and document databases can, and a change is {updates.shared} write instead of {updates.copied} (example counts).",
          links: { "c-ims-1": "active", "c-ims-2": "active", "c-ims2-2": "active" },
          flows: [{ link: "c-ims-2", op: "read", rate: "rps" }, { link: "c-ims2-2", op: "read", rate: "rps" }],
          tags: { c2: "one shared record" },
          flags: [],
          chips: [{ id: "updates", label: "Records to update (example)", metric: "updates.shared", format: "int" }],
          ref: PAST,
        }],
      },
      camera: { focus: [...TREE, "ims2"] },
      body: [
        "IBM's IMS stored every record inside one parent, as a tree: the **hierarchical model**.",
        "Like your profile documents, it handled one-to-many well but made many-to-many hard, with no joins.",
        "A record with a second parent had to be copied, as the flag shows, or linked by hand.",
        "How did the databases of the 1970s try to fix that?",
      ],
      callout: { kind: "watch", text: "Document databases met the same many-to-many problem that IMS met in the 1960s and 1970s." },
      changed: [{ sign: "+", text: "An IMS record tree, with one record needing a second parent" }],
    }),
    step({
      id: "codasyl",
      lesson: "3.2",
      name: "CODASYL",
      title: "Fix one: let records have several parents",
      opLabels: { read: "Pointer hop" },
      tag: "problem",
      show: WEB,
      links: { "n1-n2": "active", "n1-n3": "idle", "n2-n4": "active", "n3-n4": "idle" },
      flows: [{ link: "n1-n2", op: "read", rate: "rps" }, { link: "n2-n4", op: "read", rate: "rps" }],
      tags: { n1: "path starts here", n4: "two parents" },
      camera: { focus: WEB },
      body: [
        "The **network model** let a record have several parents, so many-to-many could be stored.",
        "But links were stored pointers, and reaching a record meant walking an **access path** from a root, as on stage.",
        "Programmers had to hold every path in their heads, and a new query might need new paths.",
        "The other fix took paths away from programmers altogether.",
      ],
      callout: { kind: "watch", text: "Hand-chosen access paths are fast on old hardware, but they make queries and schema changes brittle." },
      changed: [{ sign: "+", text: "Pointer links, and a path walked from the root" }],
    }),
    step({
      id: "optimiser",
      lesson: "3.3",
      name: "Optimiser",
      title: "Fix two: put the data in the open",
      opLabels: { read: "Query" },
      tag: "solution",
      show: PLAN,
      links: { "q-opt": "active", "opt-rel": "active" },
      camera: { focus: PLAN },
      panes: [
        {
          label: "Before",
          show: ["query", "opt", "rel"],
          links: { "q-opt": "active", "opt-rel": "active" },
          flows: [{ link: "q-opt", op: "read", rate: "rps" }, { link: "opt-rel", op: "read", rate: "rps" }],
          util: {},
          tags: { rel: "full scan (example)" },
        },
        {
          label: "After a new index",
          show: PLAN,
          links: { "q-opt": "active", "opt-idx": "active", "idx-rel": "active" },
          flows: [{ link: "q-opt", op: "read", rate: "rps" }, { link: "opt-idx", op: "read", rate: "rps" }, { link: "idx-rel", op: "read", rate: "rps" }],
          util: {},
          tags: { query: "unchanged" },
          highlight: ["idx"],
        },
      ],
      body: [
        "A relational table is just a set of rows: read any rows by any condition, or add one to any table.",
        "The **query optimiser** picks the access path for you, so in the After a new index view only its route changes.",
        "Old queries get faster without being rewritten.",
        "So where do your documents sit between these two?",
      ],
      callout: { kind: "key", text: "One optimiser, written once, serves every application on the database, and in the long run it beats access paths coded by hand." },
      changed: [{ sign: "+", text: "An index box, and a new route to the rows" }],
    }),
    step({
      id: "documents",
      lesson: "3.4",
      name: "Documents",
      title: "Your documents borrow from both",
      tag: "insight",
      show: ["ims", "rel", "docdb"],
      // Each era's tag names what documents took from it (link captions shrink the phone figure).
      links: { "ims-doc": "active", "rel-doc": "active" },
      tags: { ims: "gave: nesting", rel: "gave: IDs", docdb: "nested + IDs" },
      highlight: ["docdb"],
      camera: { focus: ["ims", "rel", "docdb"] },
      body: [
        "Your profile documents went back to the tree for one thing: nested one-to-many data lives inside its parent.",
        "For many-to-one and many-to-many, they work like relational databases.",
        "The region is named by an ID and looked up when the profile is read.",
        "So, tables or documents for your app?",
      ],
      callout: { kind: "key", text: "A foreign key and a document reference are the same idea, resolved by a join or a follow-up query." },
      changed: [{ sign: "~", text: "Documents: nested like IMS, referenced like relational" }],
    }),
    step({
      id: "converging",
      lesson: "4.6",
      name: "Converging",
      title: "Tables and documents are converging",
      tag: "insight",
      show: ["rel", "docdb"],
      // Features, not data: each arrow names what one model borrowed from the other.
      links: { "rel-doc": "active", "doc-rel": "active" },
      linkTags: { "doc-rel": "JSON columns", "rel-doc": "joins" },
      tags: { rel: "now holds JSON", docdb: "now joins" },
      highlight: ["rel", "docdb"],
      camera: { focus: ["rel", "docdb"] },
      body: [
        "Relational databases gained XML and then JSON support, with indexing and querying inside documents.",
        "Some document databases gained joins.",
        "Your app need not choose purely; a database that does both lets you use the mix you need.",
        "But how will your app ask for its data?",
      ],
      callout: { kind: "good", text: "Mixing relational and document features is a good direction for databases." },
      changed: [{ sign: "~", text: "Each model borrows the other's strengths" }],
    }),
    step({
      id: "arc",
      lesson: "7.1",
      name: "The arc",
      title: "Your app's data, through fifty years of models",
      tag: "recap",
      show: ARC,
      // A timeline, not a pipeline: no packets, the arrows read "then", and each era carries its year.
      links: { "ims-rel": "active", "a-rel-doc": "active", "a-rel-graph": "active" },
      flows: [],
      tags: { "a-ims": "1968", "a-rel": "1970", "a-doc": "2009, NoSQL", "a-graph": "2009, NoSQL" },
      camera: { focus: ARC },
      body: [
        "IMS kept data as one tree, and many-to-many links were hard in it, so the relational model arrived.",
        "Some apps fitted tables badly too, so NoSQL went two ways: documents for self-contained records, graphs for data where anything relates to anything.",
        "Your profiles touched all three: a tree of jobs, a region in a table, and links like a graph.",
        "When the book was written, all three were in wide use.",
      ],
      callout: { kind: "key", text: "No single model fits every job; emulating one in another is usually awkward." },
      changed: [{ sign: "+", text: "The whole arc as a timeline, from IMS in 1968 to documents and graphs in 2009" }],
    }),
  ],
};

export const historyBlock: SceneBlock = {
  scene: history,
  title: "A short history of data models",
  covers: ["2.1", "2.2", "3.1", "3.2", "3.3", "3.4", "4.6", "7.1"],
  // Records to change when a child that two parents need is edited: our example counts.
  metrics: () => ({ ...CH2_METRICS, "updates.copied": 2, "updates.shared": 1 }),
  source: "book",
  sourceNote: CH2_NOTE,
};
