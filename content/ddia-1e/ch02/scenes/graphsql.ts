// Scene "graph-in-sql" (S8; DDIA 1e, ch. 2, Property Graphs and Graph Queries in SQL; lesson.md
// 6.3, 6.6). A property graph stored as two tables, vertices and edges (Example 2-2), then the
// emigrants question asked of those tables in Cypher and in SQL.
import type { Entity, Link, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH2_METRICS, CH2_NOTE, onScreen, step } from "./step";

const at = onScreen;

const entities: Entity[] = [
  { id: "lucy", kind: "vertex", tone: "compute", variant: "person", at: at(-130, 0, 1.6, 1.6), label: "Lucy", priority: 4 },
  { id: "idaho", kind: "vertex", tone: "async", variant: "place", at: at(130, 0, 1.6, 1.6), label: "Idaho", priority: 4 },
  { id: "vertices", kind: "table", rows: 4, at: at(-130, 170, 2.4, 2), label: "vertices", priority: 4 },
  { id: "edges", kind: "table", rows: 4, cols: 3, at: at(130, 170, 2.4, 2), label: "edges", priority: 4 },
  // Step 6.6: the same question in two languages, from the same spot above the tables.
  // Card sizes follow the line counts, 4 against 29.
  { id: "cypher", kind: "code", rows: 2, scale: 0.75, at: at(0, 0, 2.25, 1.5), label: "Cypher", priority: 4 },
  { id: "sql", kind: "code", rows: 8, scale: 1.35, at: at(0, -20, 4.05, 2.7), label: "SQL", priority: 4 },
  // The Cypher pane walks a graph, not tables: Lucy, then WITHIN up from Idaho.
  { id: "q-lucy", kind: "vertex", tone: "compute", variant: "person", at: at(-200, 170, 1.6, 1.6), label: "Lucy", priority: 4 },
  { id: "q-idaho", kind: "vertex", tone: "async", variant: "place", at: at(0, 170, 1.6, 1.6), label: "Idaho", priority: 4 },
  { id: "q-usa", kind: "vertex", tone: "async", variant: "place", at: at(200, 170, 1.6, 1.6), label: "United States", priority: 4 },
];

const links: Link[] = [
  { id: "born", from: "lucy", to: "idaho", ops: ["read"], bend: "direct" },
  { id: "lucy-row", from: "lucy", to: "vertices", ops: ["write"], bend: "direct" },
  { id: "idaho-row", from: "idaho", to: "vertices", ops: ["write"], bend: "direct" },
  { id: "c-lucy", from: "cypher", to: "q-lucy", ops: ["read"], bend: "direct" },
  { id: "q-born", from: "q-lucy", to: "q-idaho", ops: ["read"], bend: "direct" },
  { id: "q-within", from: "q-idaho", to: "q-usa", ops: ["read"], bend: "direct" },
  { id: "s-v", from: "sql", to: "vertices", ops: ["read"], bend: "direct" },
  { id: "s-e", from: "sql", to: "edges", ops: ["read"], bend: "direct" },
  // The recursive join: each hop joins an edge row to its head vertex, and the scan cursors in
  // both tables loop once per hop.
  { id: "join", from: "edges", to: "vertices", ops: ["read"], bend: "direct" },
];

export const graphsql: SceneSpec = {
  id: "graph-in-sql",
  title: "A graph in two tables",
  entities,
  links,
  legend: ["read", "write"],
  steps: [
    step({
      id: "tables",
      lesson: "6.3",
      name: "Property graph",
      title: "Property graphs",
      opLabels: { write: "Row" },
      tag: "setup",
      show: ["lucy", "idaho", "vertices", "edges"],
      // Two vertex rows and one edge row, lit, with their contents as tags: the edge row names its
      // tail and head by vertex ID, so it needs no arrow of its own from either vertex.
      links: { born: "active", "lucy-row": "active", "idaho-row": "active" },
      flows: [{ link: "lucy-row", op: "write", rate: "rps" }, { link: "idaho-row", op: "write", rate: "rps" }],
      linkTags: { born: "BORN_IN" },
      rows: { vertices: 2, edges: 1 },
      scan: { vertices: { mode: "sweep", match: [0, 1] }, edges: { mode: "sweep", match: [0] } },
      tags: { lucy: "id 1", idaho: "id 2", vertices: "1 Lucy, 2 Idaho", edges: "1 → 2, BORN_IN" },
      highlight: ["edges"],
      camera: { focus: ["lucy", "idaho", "vertices", "edges"] },
      body: [
        "Each vertex has an ID, its outgoing and incoming edges, and key-value properties.",
        "Each edge has an ID, a tail vertex, a head vertex, a label and properties.",
        "Example 2-2 keeps the whole graph in two tables: one row per vertex, and one per edge.",
      ],
      callout: { kind: "key", text: "Any vertex may link to any other, and you can follow edges both ways." },
      changed: [{ sign: "+", text: "A vertices table with Lucy and Idaho, and an edges table with the BORN_IN edge between them" }],
    }),
    step({
      id: "recursive",
      lesson: "6.6",
      name: "In SQL",
      title: "The same question in SQL",
      opLabels: { read: "Query" },
      tag: "problem",
      show: ["cypher", "q-lucy", "q-idaho", "q-usa"],
      chips: [
        { id: "cy", label: "Lines of Cypher", metric: "lines.cypher", format: "int", level: "ok" },
        { id: "sq", label: "Lines of SQL", metric: "lines.sql", format: "int", level: "warn" },
      ],
      camera: { focus: ["cypher", "q-lucy", "q-idaho", "q-usa"] },
      panes: [
        {
          label: "Cypher",
          show: ["cypher", "q-lucy", "q-idaho", "q-usa"],
          links: { "c-lucy": "active", "q-born": "active", "q-within": "active" },
          flows: [{ link: "c-lucy", op: "read", rate: "rps" }, { link: "q-born", op: "read", rate: "rps" }, { link: "q-within", op: "read", rate: "rps" }],
          linkTags: { "q-born": "BORN_IN", "q-within": "WITHIN" },
          util: {},
          tags: { cypher: "WITHIN*0.." },
        },
        {
          label: "SQL",
          show: ["sql", "vertices", "edges"],
          links: { "s-e": "active", join: "active" },
          flows: [{ link: "s-e", op: "read", rate: "rps" }, { link: "join", op: "read", rate: "rps" }],
          util: {},
          scan: { edges: { mode: "loop", match: [] }, vertices: { mode: "loop", match: [] } },
          linkTags: { join: "hop 1, 2, 3 …" },
          tags: { sql: "WITH RECURSIVE", edges: "one join per hop" },
        },
      ],
      body: [
        "You can store a graph in tables, but querying it is harder.",
        "No one knows in advance how many WITHIN hops lead up to the US or Europe. So the number of joins varies.",
        "SQL handles this with a recursive common table expression, but it is clumsy.",
      ],
      callout: { kind: "key", text: "Use a model that suits the queries: 4 lines in one language can be 29 in another." },
      changed: [{ sign: "+", text: "The emigrants query: Cypher walks the graph, SQL loops joins over two tables" }],
    }),
  ],
};

export const graphsqlBlock: SceneBlock = {
  scene: graphsql,
  title: "A graph in two tables",
  covers: ["6.3", "6.6"],
  // Example 2-4 against Example 2-5.
  metrics: () => ({ ...CH2_METRICS, "lines.cypher": 4, "lines.sql": 29 }),
  source: "book",
  sourceNote: CH2_NOTE,
};
