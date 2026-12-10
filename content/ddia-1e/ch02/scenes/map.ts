// Chapter 2 at a glance (GH-53), for the book page card. One app uses three models side by side
// (polyglot persistence), each arrow carrying that model's query languages. Above, the older models
// two of them echo: documents nest like the 1968 IMS tree, graphs link like CODASYL's network. Peers,
// not lineage: nothing points from relational to the newer models. Our wording, not the book's.
import type { ChapterMapSpec } from "@/src/scene/types";
import { CH2_METRICS, onScreen, step } from "./step";

const MODELS = ["app", "doc", "rel", "graph"];
const ERAS = ["ims", "codasyl"];

export const ch02Map: ChapterMapSpec = {
  chapter: 2,
  caption: "Three data models one app can use side by side, and where they came from",
  // A phone card is too narrow for the echoes row: it keeps the app and its three models.
  phoneShow: MODELS,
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
