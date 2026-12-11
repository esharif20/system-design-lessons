// Scene "graph-in-sql" (S8; DDIA 1e, ch. 2, Property Graphs and Graph Queries in SQL; lesson.md
// 6.3, 6.6). A property graph stored as two tables, vertices and edges (Example 2-2), then the
// emigrants question asked of those tables in Cypher and in SQL.
import type { Entity, Link, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH2_METRICS, CH2_NOTE, onScreen, step } from "./step";

const PROP = { book: "ddia-1e", chapter: 2, section: "Property Graphs" };
const CYPHER = { book: "ddia-1e", chapter: 2, section: "The Cypher Query Language" };
const SQLQ = { book: "ddia-1e", chapter: 2, section: "Graph Queries in SQL" };

const at = onScreen;

const entities: Entity[] = [
  { id: "lucy", kind: "vertex", tone: "compute", variant: "person", at: at(-130, 0, 1.6, 1.6), label: "Lucy", priority: 4,
    explain: { line: "A person stored as a point in the graph", why: ["A vertex has an ID and properties, meaning named details.", "It becomes one row in the vertices table."], ref: PROP } },
  { id: "idaho", kind: "vertex", tone: "async", variant: "place", at: at(130, 0, 1.6, 1.6), label: "Idaho", priority: 4,
    explain: { line: "A place stored as another point in the graph", why: ["An edge records that Lucy was born here.", "Places and people are stored the same way."], ref: PROP } },
  { id: "vertices", kind: "table", rows: 4, at: at(-130, 170, 2.4, 2), label: "vertices", priority: 4,
    explain: { line: "A table with one row per thing", why: ["It holds each vertex’s ID and its details.", "Edges refer to these rows by ID."], ref: PROP } },
  { id: "edges", kind: "table", rows: 4, cols: 3, at: at(130, 170, 2.4, 2), label: "edges", priority: 4,
    explain: { line: "A table with one row per link", why: ["Each row names where the link starts, ends and means.", "Following links means looking up matching rows here."], ref: PROP } },
  // Step 6.6: the same question in two languages, from the same spot above the tables.
  // Card sizes follow the line counts, 4 against 29.
  { id: "cypher", kind: "code", rows: 2, scale: 0.75, at: at(0, 0, 2.25, 1.5), label: "Cypher", priority: 4,
    explain: { line: "A short query that draws the path you want", why: ["Cypher is a language designed for graphs.", "You sketch the pattern and the database finds matches."], ref: CYPHER } },
  { id: "sql", kind: "code", rows: 8, scale: 1.35, at: at(0, -20, 4.05, 2.7), label: "SQL", priority: 4,
    explain: { line: "The same question written for ordinary tables", why: ["SQL must join the tables again for each link followed.", "A recursive query, one that repeats itself, makes this possible."], ref: SQLQ } },
  // The Cypher pane walks a graph, not tables: Lucy, then WITHIN up from Idaho.
  { id: "q-lucy", kind: "vertex", tone: "compute", variant: "person", at: at(-200, 170, 1.6, 1.6), label: "Lucy", priority: 4,
    explain: { line: "The person the graph query matches", why: ["The search checks where this person was born.", "It starts a chain of links to follow."], ref: CYPHER } },
  { id: "q-idaho", kind: "vertex", tone: "async", variant: "place", at: at(0, 170, 1.6, 1.6), label: "Idaho", priority: 4,
    explain: { line: "The state where that person was born", why: ["It is linked onwards to larger places that contain it.", "The query follows however many of those links exist."], ref: CYPHER } },
  { id: "q-usa", kind: "vertex", tone: "async", variant: "place", at: at(200, 170, 1.6, 1.6), label: "United States", priority: 4,
    explain: { line: "The country the query is looking for", why: ["Reaching it shows the person was born inside it.", "The query need not say how many steps that takes."], ref: CYPHER } },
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
      title: "A property graph in two tables",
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
      whatIf: {
        label: "Which way to follow the edge",
        base: "Rows as stored",
        options: [
          {
            id: "out",
            label: "Out from Lucy",
            note: "To find what leaves Lucy, look up the edges whose tail_vertex is her ID. An index on that column finds them.",
            highlight: ["lucy"],
            scan: { vertices: { mode: "sweep", match: [0] }, edges: { mode: "sweep", match: [0] } },
            tags: { lucy: "start: id 1", idaho: "id 2", vertices: "1 Lucy, 2 Idaho", edges: "tail_vertex = 1" },
            ref: PROP,
          },
          {
            id: "in",
            label: "Into Idaho",
            note: "To find what points at Idaho, look up the edges whose head_vertex is its ID. A second index, on that column, means you can follow edges backwards too.",
            highlight: ["idaho"],
            scan: { vertices: { mode: "sweep", match: [1] }, edges: { mode: "sweep", match: [0] } },
            tags: { lucy: "id 1", idaho: "start: id 2", vertices: "1 Lucy, 2 Idaho", edges: "head_vertex = 2" },
            ref: PROP,
          },
        ],
      },
      camera: { focus: ["lucy", "idaho", "vertices", "edges"] },
      body: [
        "In a **property graph**, each vertex has an ID, its edges in and out, and key-value properties.",
        "Each edge has an ID, a tail vertex where it starts, a head vertex where it ends, a label and properties.",
        "Example 2-2 stores the whole graph in two tables, one row per vertex and one per edge.",
        "Try the options to follow an edge out of Lucy, or back into Idaho.",
      ],
      callout: { kind: "key", text: "Any vertex may link to any other, and you can follow edges both ways." },
      changed: [{ sign: "+", text: "A vertices table with Lucy and Idaho, and an edges table with BORN_IN between them" }],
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
      predict: {
        question: "The Cypher query is 4 lines long. About how long is the same query in recursive SQL?",
        options: [{ id: "same", label: "About 4 lines" }, { id: "long", label: "About 29 lines" }, { id: "huge", label: "About 400 lines" }],
        answer: "long",
        why: "{lines.sql} lines against {lines.cypher}: SQL has to spell out the walk up the WITHIN edges with recursive common table expressions.",
        ref: SQLQ,
      },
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
        "You can keep the graph in your relational tables, but querying it is harder.",
        "No one knows in advance how many WITHIN hops lead up to the US or Europe, so the number of joins varies.",
        "SQL handles this with a **recursive common table expression**, which is clumsy.",
        "A graph can also be written a third way, as plain statements.",
      ],
      callout: { kind: "key", text: "Use a model that suits the queries: 4 lines in one language can be 29 in another." },
      changed: [{ sign: "+", text: "Two views: Cypher walks the graph, SQL loops joins over two tables" }],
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
