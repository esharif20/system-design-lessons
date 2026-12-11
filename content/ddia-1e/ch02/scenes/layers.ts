// Scene "layers" (S1; DDIA 1e, ch. 2, introduction and Summary; lesson.md 1.1, 1.2, 7.2, 7.3).
// Four floors in a column, each mapping the one before onto a lower-level model; then the same app
// objects stored three ways; then the chapter's languages by model, and what it left out.
import type { Entity, Link, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH2_METRICS, CH2_NOTE, step } from "./step";

const MANY = { book: "ddia-1e", chapter: 2, section: "Many-to-One and Many-to-Many Relationships" };
const MISMATCH = { book: "ddia-1e", chapter: 2, section: "The Object-Relational Mismatch" };
const MODELS = { book: "ddia-1e", chapter: 2, section: "Data Models and Query Languages" };
const MAPREDUCE = { book: "ddia-1e", chapter: 2, section: "MapReduce Querying" };
const RECURSIVE = { book: "ddia-1e", chapter: 2, section: "Graph Queries in SQL" };
const SUMMARY = { book: "ddia-1e", chapter: 2, section: "Summary" };

const entities: Entity[] = [
  { id: "world", kind: "author", at: [-2.8, -2.8], label: "The real world", priority: 2,
    explain: { line: "The real people and things an app describes", why: ["Software starts from things in life, such as people and events.", "Each layer below turns that picture into something more mechanical."], ref: MODELS } },
  { id: "objects", kind: "layer", tone: "compute", at: [0, 0], label: "App objects", priority: 4,
    explain: { line: "How your program’s code represents those things", why: ["Objects are bundles of data that the code works with.", "They must be translated before a database can store them."], ref: MISMATCH } },
  { id: "model", kind: "layer", tone: "memory", at: [4.2, 4.2], label: "Data model", priority: 4,
    explain: { line: "The general shape the data is stored in", why: ["A data model might be tables, documents or a graph.", "It decides which questions are easy to ask."], ref: MODELS } },
  { id: "bytes", kind: "layer", tone: "storage", at: [8.4, 8.4], label: "Bytes", priority: 3,
    explain: { line: "The data as raw storage and network units", why: ["The database’s own model is stored as bytes in memory, on disk or across a network.", "How they are arranged affects how the data can be searched and changed."], ref: MODELS } },
  { id: "signals", kind: "layer", at: [12.6, 12.6], label: "Hardware", priority: 3,
    explain: { line: "The physical machinery that holds and moves bytes", why: ["Hardware represents bytes as electricity, light or magnetism.", "Higher layers hide all of this from you."], ref: MODELS } },
  // The model floor's three shapes (step 1.2 on).
  { id: "doc", kind: "document", rows: 6, at: [1.6, 8.8], label: "Document", priority: 3,
    explain: { line: "Data kept as one nested, self-contained record", why: ["It suits data that comes as self-contained records.", "Links from one record to another are expected to be rare."], ref: SUMMARY } },
  { id: "tbl", kind: "table", rows: 4, at: [7.2, 7.2], label: "Tables", priority: 3,
    explain: { line: "Data kept as rows and columns in tables", why: ["This is the relational model, which links rows in different tables.", "A join combines linked rows when you read them."], ref: MANY } },
  { id: "graph", kind: "vertex", variant: "graph", scale: 1.25, at: [10.2, 1.2], label: "Graph", priority: 3,
    explain: { line: "Data kept as things joined by links", why: ["A graph stores items and the relationships between them.", "It suits data where anything may be related to everything."], ref: SUMMARY } },
  // Models the chapter leaves out (step 7.3), in plain grey: one screen column beside the floors,
  // so a phone frames all three with the floors still readable.
  // Each drawn as its own kind of data: sequences as lines of code, collider events as a sharded
  // store, full-text search as an index from term to documents.
  { id: "genome", kind: "code", tone: "neutral", rows: 6, at: [8.3, 0.7], label: "Genome search", priority: 2,
    explain: { line: "Searching long DNA sequences for close matches", why: ["Finding similar strings of letters needs its own kind of software.", "It is a need that general data models handle poorly."], ref: SUMMARY } },
  { id: "physics", kind: "database", tone: "neutral", shards: 6, at: [12.3, 5.1], label: "Physics data", priority: 2,
    explain: { line: "Enormous volumes of results from particle experiments", why: ["The sheer amount of data calls for custom systems.", "It shows that some jobs outgrow general-purpose databases."], ref: SUMMARY } },
  { id: "text", kind: "table", tone: "neutral", rows: 4, at: [16.7, 9.1], label: "Full-text search", priority: 2,
    explain: { line: "Finding documents by the words inside them", why: ["A search index lists which documents contain each word.", "It is often used alongside a database rather than replacing it."], ref: SUMMARY } },
];

const links: Link[] = [
  { id: "w-o", from: "world", to: "objects", ops: ["write"], bend: "direct" },
  { id: "o-m", from: "objects", to: "model", ops: ["write"], bend: "direct" },
  { id: "m-b", from: "model", to: "bytes", ops: ["write"], bend: "direct" },
  { id: "b-s", from: "bytes", to: "signals", ops: ["write"], bend: "direct" },
  { id: "o-doc", from: "objects", to: "doc", ops: ["write"] },
  { id: "o-tbl", from: "objects", to: "tbl", ops: ["write"], bend: "direct" },
  { id: "o-graph", from: "objects", to: "graph", ops: ["write"] },
];

// A task on the languages step: the models that answer it easily are lit and keep their arrow; every
// model says in a few words how it would go.
const FLOOR = { doc: "o-doc", tbl: "o-tbl", graph: "o-graph" } as const;
type Model = keyof typeof FLOOR;
const task = (fits: Model[], tags: Record<Model, string>, linkTags: Partial<Record<(typeof FLOOR)[Model], string>>) => ({
  highlight: fits,
  links: Object.fromEntries(Object.entries(FLOOR).map(([model, link]) => [link, fits.includes(model as Model) ? "active" : "idle"] as const)),
  tags,
  linkTags,
});

const STACK = ["world", "objects", "model", "bytes", "signals"];

export const layers: SceneSpec = {
  id: "layers",
  title: "Models stacked on models",
  entities,
  links,
  legend: ["write"],
  steps: [
    step({
      id: "floors",
      lesson: "1.1",
      name: "Four layers",
      title: "Your app's data passes through four layers",
      tag: "setup",
      show: STACK,
      links: { "w-o": "active", "o-m": "active", "m-b": "active", "b-s": "active" },
      // No packets: the floors sit too close for one to show, and nothing here is about traffic.
      tags: { objects: "people, posts", model: "JSON, rows, graph", bytes: "memory, disk, wire", signals: "current, light" },
      highlight: ["model"],
      camera: { focus: STACK, phoneFocus: ["objects", "model", "bytes"] },
      body: [
        "Your app needs somewhere to keep its users' profiles, so start with what storing anything involves.",
        "Your code models people and posts as objects, then maps them onto a general-purpose **data model**: documents, tables or a graph.",
        "The database maps that model onto bytes, and the hardware turns bytes into current, light or magnetism.",
        "Does it matter which model you pick for that second layer?",
      ],
      callout: { kind: "key", text: "Each layer hides the one below, so different teams can work at different layers." },
      changed: [{ sign: "+", text: "Four layers, from your objects down to hardware" }],
    }),
    step({
      id: "shapes",
      lesson: "1.2",
      name: "Three shapes",
      title: "The model you pick decides what comes easily",
      tag: "insight",
      show: ["objects", "doc", "tbl", "graph"],
      // The arrows read "stored as": no packets, since nothing here is about traffic.
      links: { "o-doc": "active", "o-tbl": "active", "o-graph": "active" },
      tags: { doc: "easy: one fetch", tbl: "easy: joins", graph: "easy: links" },
      camera: { focus: ["objects", "doc", "tbl", "graph"], phoneFocus: ["objects", "tbl"] },
      body: [
        "Each of the three shapes on stage makes some tasks easy and fast, and others clumsy or slow.",
        "No model is neutral, so the one you pick shapes what your app can do.",
        "So which should hold your users' profiles? Start with the one that has led for decades.",
      ],
      callout: { kind: "key", text: "Pick the data model to suit the application: it decides which operations come easily." },
      changed: [{ sign: "~", text: "The same objects as a document, as tables and as a graph" }],
    }),
    step({
      id: "languages",
      lesson: "7.2",
      name: "Query languages",
      title: "Each model brings its own query languages",
      tag: "recap",
      show: ["objects", "doc", "tbl", "graph"],
      // Each arrow carries the languages that query that model; the graph's three include Datalog.
      links: { "o-doc": "active", "o-tbl": "active", "o-graph": "active" },
      tags: { objects: "your code" },
      linkTags: { "o-doc": "MapReduce, $group", "o-tbl": "SQL", "o-graph": "Cypher, SPARQL, Datalog" },
      highlight: ["doc", "tbl", "graph"],
      whatIf: {
        label: "Task",
        base: "All",
        options: [
          {
            id: "profile", label: "Profile", ref: MISMATCH,
            note: "Fetch one whole profile. A document holds it in one place, so one query reads it; tables need several queries or a join across them.",
            ...task(["doc"], { doc: "one fetch", tbl: "joins", graph: "many hops" }, { "o-doc": "find one profile", "o-tbl": "SELECT … JOIN" }),
          },
          {
            id: "report", label: "Report", ref: MAPREDUCE,
            note: "Count sightings per month. SQL does it with GROUP BY, and MongoDB's aggregation pipeline with a $match stage and then a $group stage.",
            ...task(["tbl", "doc"], { doc: "two stages", tbl: "group rows", graph: "poor fit" }, { "o-doc": "$match, $group", "o-tbl": "GROUP BY month" }),
          },
          {
            id: "friends", label: "Friends", ours: true,
            note: "Find a user's friends of friends. A graph query follows two friendship links; in tables each link is another join of the friendships table, and documents leave the joining to your code.",
            ...task(["graph"], { doc: "joins in code", tbl: "self-joins", graph: "two hops" }, { "o-tbl": "JOIN, JOIN", "o-graph": "follow two links" }),
          },
          {
            id: "emigrants", label: "US→EU", ref: RECURSIVE,
            note: "Find people born in the US who now live in Europe. The number of place-within-place hops is not known in advance: Cypher says it in a short pattern, while SQL needs a recursive query several times as long.",
            ...task(["graph"], { doc: "poor fit", tbl: "WITH RECURSIVE", graph: "any depth" }, { "o-tbl": "long recursive SQL", "o-graph": "[:WITHIN*0..]" }),
          },
        ],
      },
      camera: { focus: ["objects", "doc", "tbl", "graph"], phoneFocus: ["objects", "tbl"] },
      body: [
        "Your app would ask each model in its own language: SQL for tables, MapReduce or the aggregation pipeline for documents.",
        "For graphs there are Cypher, SPARQL and Datalog.",
        "CSS and XSL/XPath are not database languages, but they show the same declarative idea.",
      ],
      callout: { kind: "key", text: "Choose the model and its query language together, to suit the job." },
      changed: [{ sign: "+", text: "Each model's query languages" }],
    }),
    step({
      id: "leftout",
      lesson: "7.3",
      name: "Left out",
      title: "What the chapter left out",
      tag: "recap",
      show: ["model", "bytes", "genome", "physics", "text"],
      links: { "m-b": "active" },
      tags: { bytes: "chapter 3", genome: "sequences", physics: "event bursts", text: "term → documents" },
      highlight: ["bytes"],
      camera: { focus: ["model", "bytes", "genome", "physics", "text"], phoneFocus: ["model", "bytes", "genome", "physics", "text"] },
      body: [
        "The book names three needs these models don't cover: genome search, particle physics data and full-text search.",
        "Next, chapter 3 goes down a layer, to how databases store your data as bytes.",
      ],
      callout: { kind: "watch", text: "Specialised data can need specialised tools beyond relational, document and graph models." },
      changed: [{ sign: "+", text: "Three specialised models, with the bytes layer in place of hardware" }],
    }),
  ],
};

export const layersBlock: SceneBlock = {
  scene: layers,
  title: "Models stacked on models",
  covers: ["1.1", "1.2", "7.2", "7.3"],
  metrics: () => CH2_METRICS,
  source: "book",
  sourceNote: CH2_NOTE,
};
