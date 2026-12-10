// Chapter 2 at a glance (GH-53), for the book page card. The three models side by side, each with
// its data glyph, what it suits and its query-language family, laid along the chapter's history:
// the IMS tree, then relational, then NoSQL's two directions. Our wording, not the book's.
import type { ChapterMapSpec } from "@/src/scene/types";
import { CH2_METRICS, onScreen, step } from "./step";

export const ch02Map: ChapterMapSpec = {
  chapter: 2,
  caption: "From the 1968 tree to tables, documents and graphs, and what each model suits",
  metrics: CH2_METRICS,
  scene: {
    id: "ch02-map",
    title: "Chapter 2 at a glance",
    entities: [
      { id: "ims", kind: "document", tone: "async", rows: 5, at: onScreen(-300, 10, 2.4, 2), label: "Hierarchical, 1968", priority: 3 },
      { id: "rel", kind: "table", rows: 4, at: onScreen(-50, 10, 2.4, 2), label: "Relational, 1970", priority: 5 },
      { id: "doc", kind: "document", rows: 6, at: onScreen(240, -70, 2.4, 2), label: "Document: trees", priority: 5 },
      { id: "graph", kind: "vertex", variant: "graph", scale: 1.25, at: onScreen(240, 110, 2, 2), label: "Graph: links", priority: 5 },
    ],
    links: [
      { id: "ims-rel", from: "ims", to: "rel", ops: ["write"], bend: "direct" },
      { id: "rel-doc", from: "rel", to: "doc", ops: ["write"], bend: "direct" },
      { id: "rel-graph", from: "rel", to: "graph", ops: ["write"], bend: "direct" },
    ],
    legend: [],
    steps: [
      step({
        id: "map",
        name: "At a glance",
        title: "Chapter 2 at a glance",
        tag: "recap",
        show: ["ims", "rel", "doc", "graph"],
        // A timeline, not traffic: the arrows read "then", so no packets.
        links: { "ims-rel": "active", "rel-doc": "active", "rel-graph": "active" },
        linkTags: { "rel-doc": "NoSQL, 2009", "rel-graph": "NoSQL, 2009" },
        tags: { ims: "one tree", rel: "SQL, joins", doc: "MapReduce, $group", graph: "Cypher, SPARQL" },
        camera: { focus: ["ims", "rel", "doc", "graph"] },
        body: [],
        callout: { kind: "key", text: "" },
      }),
    ],
  },
};
