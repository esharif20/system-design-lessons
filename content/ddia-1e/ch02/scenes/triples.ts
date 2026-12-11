// Scene "triples-datalog" (S9; DDIA 1e, ch. 2, Triple-Stores and SPARQL, The Foundation: Datalog;
// lesson.md 6.7-6.11). The example graph as subject-predicate-object statements; Turtle and RDF/XML;
// SPARQL over the triples; how a graph differs from CODASYL; Datalog rules firing in rounds.
import type { Entity, Link, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH2_METRICS, CH2_NOTE, onScreen, step } from "./step";

const GRAPH = { book: "ddia-1e", chapter: 2, section: "Graph-Like Data Models" };
const CYPHER = { book: "ddia-1e", chapter: 2, section: "The Cypher Query Language" };
const TRIPLE = { book: "ddia-1e", chapter: 2, section: "Triple-Stores and SPARQL" };
const DATALOG = { book: "ddia-1e", chapter: 2, section: "The Foundation: Datalog" };

const V = 1.6; // vertex footprint
const entities: Entity[] = [
  { id: "lucy", kind: "vertex", tone: "compute", variant: "person", at: onScreen(-140, 0, V, V), label: "lucy", priority: 4,
    explain: { line: "A person who appears in the stored facts", why: ["Each detail about her becomes its own short statement.", "A statement has a subject, a predicate (the link) and an object."], ref: TRIPLE } },
  { id: "alain", kind: "vertex", tone: "compute", variant: "person", at: onScreen(140, 0, V, V), label: "alain", priority: 4,
    explain: { line: "A second person, married to Lucy", why: ["He and Lucy are married and live in London.", "He comes from Beaune, in France."], ref: GRAPH } },
  { id: "triples", kind: "table", tone: "async", rows: 6, cols: 3, at: onScreen(0, 180, 2.4, 2), label: "Triples", priority: 4,
    explain: { line: "A store of facts, each with three parts", why: ["Every property and link is kept as one such statement.", "One uniform shape makes the data easy to extend."], ref: TRIPLE } },
  // Step 6.7 draws the store itself: rows of (subject | predicate | object) cells. The third row is
  // the fact the learner adds, (alain, born_in, beaune), as in the book's Turtle example.
  { id: "tt", kind: "cells", variant: "page", rows: 3, cells: 9, scale: 1.3, at: onScreen(0, 180, 2.4, 2), label: "Triples", priority: 4,
    explain: { line: "The triple-store: one row per fact, in three parts", why: ["Subject, predicate, object: the same shape for a property and an edge.", "A new fact is just one more row."], ref: TRIPLE } },
  // Step 6.8: one graph, two file formats.
  { id: "turtle", kind: "code", rows: 3, at: onScreen(0, 0, 3, 2), label: "Turtle", priority: 4,
    explain: { line: "A compact way to write triples as text", why: ["It is a file format that people can read easily.", "It carries the same facts as other formats."], ref: TRIPLE } },
  { id: "rdfxml", kind: "code", rows: 8, at: onScreen(0, 190, 3, 2), label: "RDF/XML", priority: 4,
    explain: { line: "A wordier way to write the same triples", why: ["It uses XML, a format built from nested tags.", "Tools can convert between it and Turtle."], ref: TRIPLE } },
  // The semantic web's hope: sites publish triples, and they merge into one web of data.
  { id: "web", kind: "vertex", variant: "graph", scale: 1.25, at: onScreen(280, 95, 2, 2), label: "Web of data", priority: 4,
    explain: { line: "Facts from many websites merged into one graph", why: ["RDF is a standard way to publish triples.", "The hope was that separate sites’ data would join up."], ref: TRIPLE } },
  // Step 6.9: SPARQL matches patterns over the triples.
  { id: "sparql", kind: "code", rows: 2, at: onScreen(0, 0, 3, 2), label: "SPARQL", priority: 4,
    explain: { line: "A query language for searching triples", why: ["You write patterns with blanks, called variables.", "The database fills the blanks with matching facts."], ref: TRIPLE } },
  // Step 6.10: CODASYL's ordered path from a root, against a graph's direct lookup.
  { id: "root", kind: "vertex", tone: "async", at: onScreen(0, 0, V, V), label: "Root record", priority: 3,
    explain: { line: "The fixed starting record in the old model", why: ["In CODASYL, you reached data by walking from here.", "The route had to be known in advance."], ref: TRIPLE } },
  { id: "child", kind: "vertex", tone: "async", at: onScreen(0, 130, V, V), label: "Child 1 of n", priority: 3,
    explain: { line: "One record in an ordered list along the way", why: ["You pass through records like this to get further.", "The program has to manage that order itself."], ref: TRIPLE } },
  { id: "target", kind: "vertex", tone: "async", variant: "place", at: onScreen(0, 260, V, V), label: "Wanted record", priority: 3,
    explain: { line: "The record the program is trying to reach", why: ["In the old model, only a set path led to it.", "The schema decided which records could link to it."], ref: TRIPLE } },
  { id: "index", kind: "table", rows: 3, at: onScreen(0, 0, 2.4, 2), label: "Index on name", priority: 3,
    explain: { line: "A lookup shortcut for finding vertices by name", why: ["With an index on names, a query can find a vertex quickly.", "It can then follow edges onwards from there."], ref: CYPHER } },
  { id: "any", kind: "vertex", variant: "place", at: onScreen(0, 190, V, V), label: "Any vertex", priority: 3,
    explain: { line: "A vertex you can reach directly", why: ["A vertex is one thing in a graph.", "Any vertex may link to any other, in no set order."], ref: TRIPLE } },
  // Step 6.11: Datalog facts, rules, and the facts the rules derive.
  { id: "facts", kind: "table", tone: "async", rows: 5, at: onScreen(-160, 0, 2.4, 2), label: "Facts", priority: 4,
    explain: { line: "The plain statements Datalog starts from", why: ["Each one says something true, such as one place containing another.", "Rules use them to work out more."], ref: DATALOG } },
  { id: "rules", kind: "code", rows: 3, at: onScreen(0, 170, 3, 2), label: "Rules", priority: 4,
    explain: { line: "Instructions for deriving new facts from known ones", why: ["Datalog is a language built from rules like these.", "A rule can use its own results, following chains of links."], ref: DATALOG } },
  // Figure 2-6: rule 1 gives three rows, then two rule-2 rounds add two and one: six in all.
  { id: "derived", kind: "table", rows: 6, at: onScreen(160, 0, 2.4, 2), label: "within_recursive", priority: 4,
    explain: { line: "New facts that the rules have worked out", why: ["Each round can add facts built on the previous round.", "It stops growing when nothing new follows."], ref: DATALOG } },
];

const links: Link[] = [
  { id: "married", from: "lucy", to: "alain", ops: ["read"], bend: "direct" },
  { id: "lucy-t", from: "lucy", to: "triples", ops: ["write"], bend: "direct" },
  { id: "lucy-tt", from: "lucy", to: "tt", ops: ["write"], bend: "direct" },
  { id: "alain-tt", from: "alain", to: "tt", ops: ["write"], bend: "direct" },
  { id: "alain-t", from: "alain", to: "triples", ops: ["write"], bend: "direct" },
  { id: "convert", from: "turtle", to: "rdfxml", ops: ["write"], bend: "direct" },
  { id: "t-web", from: "turtle", to: "web", ops: ["write"], bend: "direct" },
  { id: "x-web", from: "rdfxml", to: "web", ops: ["write"], bend: "direct" },
  { id: "sparql-t", from: "sparql", to: "triples", ops: ["read"], bend: "direct" },
  { id: "walk1", from: "root", to: "child", ops: ["read"], bend: "direct" },
  { id: "walk2", from: "child", to: "target", ops: ["read"], bend: "direct" },
  { id: "jump", from: "index", to: "any", ops: ["read"], bend: "direct" },
  { id: "facts-rules", from: "facts", to: "rules", ops: ["read"], bend: "direct" },
  { id: "rules-derived", from: "rules", to: "derived", ops: ["write"], bend: "direct", offset: 0.35 },
  { id: "derived-rules", from: "derived", to: "rules", ops: ["read"], bend: "direct", offset: 0.35 },
];

const STATEMENTS = ["lucy", "alain", "triples"];
const STORE = ["lucy", "alain", "tt"];
const TRIPLES = ["lucy", "age", "33", "lucy", "marriedTo", "alain", "alain", "born_in", "beaune"];

export const triples: SceneSpec = {
  id: "triples-datalog",
  title: "Triples, SPARQL, CODASYL and Datalog",
  entities,
  links,
  legend: ["read", "write"],
  steps: [
    step({
      id: "triples",
      lesson: "6.7",
      name: "Triples",
      title: "Triple-stores: every fact in three parts",
      opLabels: { write: "Fact" },
      tag: "setup",
      show: STORE,
      links: { married: "active", "lucy-tt": "active", "alain-tt": "active" },
      flows: [{ link: "lucy-tt", op: "write", rate: "rps", quiet: true }, { link: "alain-tt", op: "write", rate: "rps", quiet: true }],
      linkTags: { married: "marriedTo" },
      cells: { tt: { n: 6, text: TRIPLES } },
      tags: { tt: "subject | predicate | object" },
      camera: { focus: STORE },
      whatIf: {
        label: "Show",
        base: "Both facts",
        options: [
          {
            id: "property", label: "The property", ref: TRIPLE,
            note: "(lucy, age, 33): the object is a plain value, so this row is a property of Lucy's vertex.",
            links: { married: "idle", "lucy-tt": "active" },
            flows: [{ link: "lucy-tt", op: "write", rate: "rps", quiet: true }],
            cells: { tt: { n: 6, text: TRIPLES, lit: [0, 1, 2] } },
            highlight: ["lucy"],
          },
          {
            id: "edge", label: "The edge", ref: TRIPLE,
            note: "(lucy, marriedTo, alain): the object is another vertex, so this row is the edge drawn between them.",
            links: { married: "active", "alain-tt": "active" },
            flows: [{ link: "alain-tt", op: "write", rate: "rps", quiet: true }],
            cells: { tt: { n: 6, text: TRIPLES, lit: [3, 4, 5] } },
            highlight: ["lucy", "alain"],
          },
          {
            id: "add", label: "Add a fact", ref: TRIPLE,
            note: "(alain, born_in, beaune) is one more row: no schema to change, the same three parts as every other fact.",
            links: { married: "active", "alain-tt": "active" },
            flows: [{ link: "alain-tt", op: "write", rate: "rps", quiet: true }],
            cells: { tt: { n: 9, text: TRIPLES, lit: [6, 7, 8] } },
            highlight: ["alain"],
          },
        ],
      },
      body: [
        "A **triple-store** holds every fact as subject, predicate, object, as in (Jim, likes, bananas).",
        "If the object is a plain value, the triple is a property, such as (lucy, age, 33).",
        "If it is another vertex, the triple is an edge, such as (lucy, marriedTo, alain).",
        "Pick a row to see which it is, or add one: it is mostly your property graph, said another way.",
      ],
      callout: { kind: "key", text: "Triples express the same graph with one uniform statement shape." },
      changed: [{ sign: "+", text: "A readable subject | predicate | object table; switches light a property, an edge, or add a fact" }],
    }),
    step({
      id: "rdf",
      lesson: "6.8",
      name: "RDF",
      title: "RDF and the semantic web",
      opLabels: { write: "Triple" },
      tag: "insight",
      // Two sites publish the same kind of triples in two formats (3 lines against 8); Jena converts
      // between them, and both merge into one graph, the hoped-for web of data.
      show: ["turtle", "rdfxml", "web"],
      links: { convert: "active", "t-web": "active", "x-web": "active" },
      flows: [{ link: "t-web", op: "write", rate: "rps" }, { link: "x-web", op: "write", rate: "rps" }],
      linkTags: { convert: "Apache Jena" },
      tags: { turtle: "site A: compact", rdfxml: "site B: verbose", web: "merged triples" },
      camera: { focus: ["turtle", "rdfxml", "web"] },
      body: [
        "The semantic web hoped sites would publish machine-readable data in **RDF**, forming one web of data.",
        "The hype peaked in the early 2000s; when the book was written, it had still not worked in practice.",
        "For your app, triples still make a good internal data model.",
      ],
      callout: { kind: "key", text: "Judge triples on their own merits, separately from the semantic web's hype." },
      changed: [{ sign: "+", text: "Triples from two sites, as Turtle and as RDF/XML, merging into one web of data" }],
    }),
    step({
      id: "sparql",
      lesson: "6.9",
      name: "SPARQL",
      title: "SPARQL: the emigrants query, shorter still",
      opLabels: { read: "Query" },
      tag: "solution",
      show: ["sparql", "triples"],
      links: { "sparql-t": "active" },
      flows: [{ link: "sparql-t", op: "read", rate: "rps" }],
      scan: { triples: { mode: "sweep", match: [1, 3, 4] } },
      // The pattern binds a variable: the lit rows are the ones it matched, and the caption says what
      // ?person became.
      linkTags: { "sparql-t": "?person = lucy" },
      tags: { sparql: "bornIn / within*" },
      camera: { focus: ["sparql", "triples"] },
      body: [
        "**SPARQL**, pronounced \"sparkle\", queries triple-stores that use RDF.",
        "Cypher borrowed its pattern matching from the older SPARQL, so the two read alike.",
        "The emigrants query is even shorter here: :bornIn / :within* climbs the chain.",
        "But doesn't all this linking look like CODASYL again?",
      ],
      callout: { kind: "key", text: "RDF uses predicates for both properties and edges, so one syntax matches both." },
      changed: [{ sign: "+", text: "A SPARQL pattern matching triples" }],
    }),
    step({
      id: "codasyl",
      lesson: "6.10",
      name: "Not CODASYL",
      title: "Isn't this CODASYL again?",
      opLabels: { read: "Traversal" },
      tag: "insight",
      show: ["root", "child", "target"],
      camera: { focus: ["root", "child", "target"] },
      panes: [
        {
          label: "CODASYL",
          show: ["root", "child", "target"],
          links: { walk1: "active", walk2: "active" },
          flows: [{ link: "walk1", op: "read", rate: "rps" }, { link: "walk2", op: "read", rate: "rps" }],
          util: {},
          // The four differences, one per caption across the two panes: schema, access, order, query.
          tags: { root: "walk from the root", child: "ordered list", target: "schema fixes links" },
        },
        {
          label: "Graph",
          show: ["index", "any"],
          links: { jump: "active" },
          flows: [{ link: "jump", op: "read", rate: "rps" }],
          util: {},
          linkTags: { jump: "any link allowed" },
          tags: { index: "declarative query", any: "direct, unordered" },
        },
      ],
      body: [
        "A graph database can look like the old network model, but it differs in four ways.",
        "No schema limits what links to what, and any vertex can be fetched directly by its ID or an index.",
        "Nothing is stored in order, and queries can be declarative.",
        "Underneath many of these languages sits an older one.",
      ],
      callout: { kind: "key", text: "Graphs keep CODASYL's many-to-many power and drop its rigidity." },
      changed: [{ sign: "~", text: "A walk from a root, against a direct jump" }],
    }),
    step({
      id: "datalog",
      lesson: "6.11",
      name: "Datalog",
      title: "Datalog, the foundation",
      opLabels: { read: "Match", write: "Derived fact" },
      tag: "recap",
      show: ["facts", "rules", "derived"],
      links: { "facts-rules": "active", "rules-derived": "active", "derived-rules": "active" },
      flows: [{ link: "facts-rules", op: "read", rate: "rps" }, { link: "rules-derived", op: "write", rate: "rps" }, { link: "derived-rules", op: "read", rate: "rps" }],
      scan: { derived: { mode: "loop", match: [0, 1, 2, 3, 4, 5] } },
      // Figure 2-6's rounds: rule 1 gives three rows, then each pass of rule 2 adds two, then one.
      linkTags: { "derived-rules": "next round" },
      tags: { facts: "within(idaho, usa)", rules: "migrated: Lucy", derived: "rows: 3, +2, +1" },
      whatIf: {
        label: "Which rules run",
        base: "Rules 1 and 2",
        options: [{
          id: "rule1",
          label: "Rule 1 only",
          note: "Rule 1 on its own names each place and stops, so nothing says Idaho is within North America. Rule 2, which uses its own results, is what climbs the WITHIN chain.",
          links: { "facts-rules": "active", "rules-derived": "active", "derived-rules": "idle" },
          flows: [{ link: "facts-rules", op: "read", rate: "rps" }, { link: "rules-derived", op: "write", rate: "rps" }],
          rows: { derived: 3 },
          scan: { derived: { mode: "loop", match: [0, 1, 2] } },
          linkTags: {},
          tags: { facts: "within(idaho, usa)", rules: "rule 1 only", derived: "rows: 3" },
          ref: DATALOG,
        }],
      },
      camera: { focus: ["facts", "rules", "derived"] },
      body: [
        "**Datalog** is older than SPARQL and Cypher, and later languages build on it.",
        "A fact is written predicate(subject, object), and rules define new predicates from facts, from other rules, even from themselves.",
        "Rule 1 names every place, and Rule 2 climbs one WITHIN level per round, until Idaho is within North America (Figure 2-6).",
        "Then the query migrated(Who, 'United States', 'Europe') finds Lucy.",
      ],
      callout: { kind: "key", text: "Datalog rules combine and reuse like functions, so a complex query grows piece by piece: awkward for one-offs, strong for complex data." },
      changed: [{ sign: "+", text: "Facts, rules and the facts the rules derive" }],
    }),
  ],
};

export const triplesBlock: SceneBlock = {
  scene: triples,
  title: "Triples, SPARQL, CODASYL and Datalog",
  covers: ["6.7", "6.8", "6.9", "6.10", "6.11"],
  metrics: () => CH2_METRICS,
  source: "book",
  sourceNote: CH2_NOTE,
};
