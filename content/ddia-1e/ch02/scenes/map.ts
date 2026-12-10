// Chapter 2 at a glance (GH-53), for the book page card. One app uses three models side by side
// (polyglot persistence), each arrow carrying that model's query languages. Above, the older models
// two of them echo: documents nest like the 1968 IMS tree, graphs link like CODASYL's network. Peers,
// not lineage: nothing points from relational to the newer models. Our wording, not the book's.
import type { ChapterMapSpec } from "@/src/scene/types";
import { CH2_METRICS, onScreen, step } from "./step";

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
      { id: "ims", kind: "document", tone: "async", rows: 5, at: onScreen(-300, -130, 2.4, 2), label: "IMS tree, 1968", priority: 3 },
      { id: "app", kind: "app_server", at: onScreen(0, -130, 2, 2), label: "Your app", priority: 4 },
      { id: "codasyl", kind: "vertex", tone: "async", variant: "graph", scale: 1.25, at: onScreen(300, -130, 2, 2), label: "CODASYL, 1970s", priority: 3 },
      { id: "doc", kind: "document", rows: 6, at: onScreen(-300, 60, 2.4, 2), label: "Document, 2009", priority: 5 },
      { id: "rel", kind: "table", rows: 4, at: onScreen(0, 60, 2.4, 2), label: "Relational, 1970", priority: 5 },
      { id: "graph", kind: "vertex", variant: "graph", scale: 1.25, at: onScreen(300, 60, 2, 2), label: "Graph, 2009", priority: 5 },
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
