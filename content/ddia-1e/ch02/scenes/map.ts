// Chapter 2 at a glance (GH-53), for the book page card. One app uses three models side by side
// (polyglot persistence), each arrow carrying that model's query languages. Above, the older models
// two of them echo: documents nest like the 1968 IMS tree, graphs link like CODASYL's network. Peers,
// not lineage: nothing points from relational to the newer models. Our wording, not the book's.
import type { ChapterMapSpec } from "@/src/scene/types";
import { CH2_METRICS, onScreen, step } from "./step";

const TODAY = { book: "ddia-1e", chapter: 2, section: "Relational Versus Document Databases Today" };
const REL = { book: "ddia-1e", chapter: 2, section: "Relational Model Versus Document Model" };
const NOSQL = { book: "ddia-1e", chapter: 2, section: "The Birth of NoSQL" };
const PAST = { book: "ddia-1e", chapter: 2, section: "Are Document Databases Repeating History?" };
const GRAPH = { book: "ddia-1e", chapter: 2, section: "Graph-Like Data Models" };

const MODELS = ["app", "doc", "rel", "graph"];
const ERAS = ["ims", "codasyl"];

// A phone card is too narrow for three columns side by side: two columns of eras over their echoes,
// with the app and its relational store down the middle. Screen px, as the desktop positions are.
const PHONE_AT: Record<string, [number, number]> = {
  ims: onScreen(-160, 0, 2.4, 2),
  codasyl: onScreen(160, 0, 2, 2),
  app: onScreen(0, 85, 2, 2),
  doc: onScreen(-160, 170, 2.4, 2),
  graph: onScreen(160, 170, 2, 2),
  rel: onScreen(0, 340, 2.4, 2),
};

export const ch02Map: ChapterMapSpec & { phoneAt: typeof PHONE_AT; phoneNote: string } = {
  chapter: 2,
  caption: "Three data models one app can use side by side, and where they came from",
  phoneAt: PHONE_AT,
  // A phone card has no room for the languages on the arrows, so the caption names them there.
  phoneNote: "Queried with MapReduce and $group (document), SQL (relational), and Cypher, SPARQL and Datalog (graph).",
  metrics: CH2_METRICS,
  scene: {
    id: "ch02-map",
    title: "Chapter 2 at a glance",
    entities: [
      { id: "ims", kind: "document", tone: "async", rows: 5, at: onScreen(-300, -130, 2.4, 2), label: "IMS tree, 1968", priority: 3,
        explain: { line: "An early database that stored records as trees", why: ["Each record was nested inside one parent.", "Document databases bring back this nesting idea."], ref: PAST } },
      { id: "app", kind: "app_server", at: onScreen(0, -130, 2, 2), label: "Your app", priority: 4,
        explain: { line: "Your program, using whichever database suits each job", why: ["It can talk to several data models side by side.", "Each model has its own way of being queried."], ref: NOSQL } },
      { id: "codasyl", kind: "vertex", tone: "async", variant: "graph", scale: 1.25, at: onScreen(300, -130, 2, 2), label: "CODASYL, 1970s", priority: 3,
        explain: { line: "An older model that linked records with pointers", why: ["Records could have several parents, forming a network.", "Graph databases revisit linked data, with far more freedom."], ref: PAST } },
      { id: "doc", kind: "document", rows: 6, at: onScreen(-300, 60, 2.4, 2), label: "Document, 2009", priority: 5,
        explain: { line: "A database storing self-contained nested records", why: ["It keeps related details together in one place.", "It suits data that is mostly read as a whole."], ref: TODAY } },
      { id: "rel", kind: "table", rows: 4, at: onScreen(0, 60, 2.4, 2), label: "Relational, 1970", priority: 5,
        explain: { line: "A database storing data in linked tables", why: ["It combines rows using joins, which match them by ID.", "It remains a solid choice for many kinds of data."], ref: REL } },
      { id: "graph", kind: "vertex", variant: "graph", scale: 1.25, at: onScreen(300, 60, 2, 2), label: "Graph, 2009", priority: 5,
        explain: { line: "A database storing things and their links", why: ["It follows relationships directly, however many steps they take.", "It suits data where many things connect to many others."], ref: GRAPH } },
    ],
    links: [
      { id: "a-doc", from: "app", to: "doc", ops: ["read"], bend: "direct" },
      { id: "a-rel", from: "app", to: "rel", ops: ["read"], bend: "direct" },
      { id: "a-graph", from: "app", to: "graph", ops: ["read"], bend: "direct" },
      // Echoes, drawn idle: the idea came back, no data moves.
      { id: "ims-doc", from: "ims", to: "doc", ops: ["read"], bend: "direct" },
      { id: "codasyl-graph", from: "codasyl", to: "graph", ops: ["read"], bend: "direct" },
    ],
    legend: ["read"],
    steps: [
      step({
        id: "map",
        name: "At a glance",
        title: "Chapter 2 at a glance",
        tag: "recap",
        show: [...ERAS, ...MODELS],
        links: { "a-doc": "active", "a-rel": "active", "a-graph": "active", "ims-doc": "idle", "codasyl-graph": "idle" },
        flows: (["a-doc", "a-rel", "a-graph"] as const).map((link) => ({ link, op: "read" as const, rate: "rps" })),
        linkTags: { "a-doc": "MapReduce, $group", "a-rel": "SQL", "a-graph": "Cypher, SPARQL, Datalog" },
        tags: { ims: "nesting", codasyl: "links", doc: "nested trees", rel: "joins", graph: "many-to-many" },
        camera: { focus: [...ERAS, ...MODELS] },
        body: [],
        callout: { kind: "key", text: "" },
      }),
    ],
  },
};
