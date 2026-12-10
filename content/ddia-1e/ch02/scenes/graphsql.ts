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
  { id: "edges", kind: "table", rows: 4, at: at(130, 170, 2.4, 2), label: "edges", priority: 4 },
  // Step 6.6: the same question in two languages, from the same spot above the tables.
  { id: "cypher", kind: "code", rows: 4, at: at(0, 0, 3, 2), label: "Cypher", priority: 4 },
  { id: "sql", kind: "code", rows: 8, at: at(0, 0, 3, 2), label: "SQL", priority: 4 },
];

const links: Link[] = [
  { id: "born", from: "lucy", to: "idaho", ops: ["read"], bend: "direct" },
  { id: "lucy-row", from: "lucy", to: "vertices", ops: ["write"], bend: "direct" },
  { id: "idaho-row", from: "idaho", to: "vertices", ops: ["write"], bend: "direct" },
  // Example 2-2 stores each edge as a row too: Lucy's BORN_IN edge, written from its tail.
  { id: "edge-row", from: "lucy", to: "edges", ops: ["write"], bend: "direct" },
  { id: "c-v", from: "cypher", to: "vertices", ops: ["read"], bend: "direct" },
  { id: "c-e", from: "cypher", to: "edges", ops: ["read"], bend: "direct" },
  { id: "s-v", from: "sql", to: "vertices", ops: ["read"], bend: "direct" },
  { id: "s-e", from: "sql", to: "edges", ops: ["read"], bend: "direct" },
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
      tag: "setup",
      show: ["lucy", "idaho", "vertices", "edges"],
      links: { born: "active", "lucy-row": "active", "idaho-row": "active", "edge-row": "active" },
      flows: [{ link: "lucy-row", op: "write", rate: "rps" }, { link: "idaho-row", op: "write", rate: "rps" }, { link: "edge-row", op: "write", rate: "rps" }],
      linkTags: { born: "BORN_IN", "edge-row": "BORN_IN row" },
      tags: { lucy: "id, properties", vertices: "one row per vertex", edges: "tail, head, label" },
      highlight: ["edges"],
      camera: { focus: ["lucy", "idaho", "vertices", "edges"] },
      body: [
        "Each vertex has an ID, its outgoing and incoming edges, and key-value properties.",
        "Each edge has an ID, a tail vertex, a head vertex, a label and properties.",
        "Example 2-2 keeps the whole graph in two tables: one row per vertex, and one per edge.",
      ],
      callout: { kind: "key", text: "Any vertex may link to any other, and you can follow edges both ways." },
      changed: [{ sign: "+", text: "A vertices table and an edges table" }],
    }),
    step({
      id: "recursive",
      lesson: "6.6",
      name: "In SQL",
      title: "The same question in SQL",
      tag: "problem",
      show: ["cypher", "vertices", "edges"],
      chips: [
        { id: "cy", label: "Lines of Cypher", metric: "lines.cypher", format: "int", level: "ok" },
        { id: "sq", label: "Lines of SQL", metric: "lines.sql", format: "int", level: "warn" },
      ],
      camera: { focus: ["cypher", "vertices", "edges"] },
      panes: [
        {
          label: "Cypher",
          show: ["cypher", "vertices", "edges"],
          links: { "c-v": "active", "c-e": "active" },
          flows: [{ link: "c-v", op: "read", rate: "rps" }, { link: "c-e", op: "read", rate: "rps" }],
          util: {},
          tags: { cypher: "WITHIN*0.." },
        },
        {
          label: "SQL",
          show: ["sql", "vertices", "edges"],
          links: { "s-v": "active", "s-e": "active" },
          flows: [{ link: "s-v", op: "read", rate: "rps" }, { link: "s-e", op: "read", rate: "rps" }],
          util: {},
          scan: { edges: { mode: "loop", match: [] } },
          tags: { sql: "WITH RECURSIVE", edges: "one join per hop" },
        },
      ],
      body: [
        "You can store a graph in tables, but querying it is harder.",
        "No one knows in advance how many WITHIN hops lead up to the US or Europe. So the number of joins varies.",
        "SQL handles this with a recursive common table expression, but it is clumsy.",
      ],
      callout: { kind: "key", text: "Use a model that suits the queries: 4 lines in one language can be 29 in another." },
      changed: [{ sign: "+", text: "The emigrants query, in Cypher and in SQL" }],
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
