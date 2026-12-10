// Scene "graph" (S7; DDIA 1e, ch. 2, Graph-Like Data Models, Property Graphs and The Cypher Query
// Language; lesson.md 6.1, 6.2, 6.4, 6.5). Figure 2-5 on the floor: Lucy's places climb to North
// America, Alain's climb through Côte-d'Or and Bourgogne to France and Europe, and both live in
// London. Cypher lights the path.
import type { Entity, Link, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH2_METRICS, CH2_NOTE, step } from "./step";

// Vertex centres (floor cells) are chosen on screen: one column per hierarchy, 110px between rows,
// so every edge runs as one straight line. A vertex is 1.6 cells, so `at` is the centre minus 0.8.
const v = (id: string, label: string, cx: number, cy: number, variant: "person" | "place", priority = 3): Entity => ({
  id, kind: "vertex", tone: variant === "person" ? "compute" : "async", variant, at: [cx - 0.8, cy - 0.8], label, priority,
});

export const lucyGraph: Entity[] = [
  v("lucy", "Lucy", 8.75, 14.82, "person", 5),
  v("alain", "Alain", 12.86, 10.71, "person", 5),
  v("idaho", "Idaho", 4.82, 10.89, "place"),
  v("usa", "United States", 0.89, 6.96, "place", 4),
  v("namerica", "North America", -3.04, 3.04, "place"),
  v("beaune", "Beaune", 8.93, 6.79, "place"),
  // The département and région between Beaune and France: Figure 2-5 has them, and step 6.4's
  // point about French régions against US states rests on them.
  v("cotedor", "Côte-d'Or", 5.0, 2.86, "place"),
  v("bourgogne", "Bourgogne", 1.07, -1.07, "place"),
  // The top row runs across: Bourgogne, France, then Europe above the United Kingdom, so the figure
  // keeps its original height and every edge stays straight.
  v("france", "France", 3.13, -3.13, "place"),
  v("europe", "Europe", 5.18, -5.18, "place", 4),
  v("london", "London", 14.73, 16.7, "place", 4),
  v("england", "England", 16.96, 6.61, "place"),
  v("uk", "United Kingdom", 13.04, 2.68, "place"),
];

export const lucyEdges: Link[] = [
  { id: "married", from: "lucy", to: "alain", ops: ["read"], bend: "direct" },
  { id: "lucy-born", from: "lucy", to: "idaho", ops: ["read"], bend: "direct" },
  { id: "idaho-usa", from: "idaho", to: "usa", ops: ["read"], bend: "direct" },
  { id: "usa-na", from: "usa", to: "namerica", ops: ["read"], bend: "direct" },
  { id: "alain-born", from: "alain", to: "beaune", ops: ["read"], bend: "direct" },
  { id: "beaune-cotedor", from: "beaune", to: "cotedor", ops: ["read"], bend: "direct" },
  { id: "cotedor-bourgogne", from: "cotedor", to: "bourgogne", ops: ["read"], bend: "direct" },
  { id: "bourgogne-france", from: "bourgogne", to: "france", ops: ["read"], bend: "direct" },
  { id: "france-europe", from: "france", to: "europe", ops: ["read"], bend: "direct" },
  { id: "lucy-lives", from: "lucy", to: "london", ops: ["read"], bend: "direct" },
  { id: "alain-lives", from: "alain", to: "london", ops: ["read"], bend: "direct" },
  { id: "london-england", from: "london", to: "england", ops: ["read"], bend: "direct" },
  { id: "england-uk", from: "england", to: "uk", ops: ["read"], bend: "direct" },
  { id: "uk-europe", from: "uk", to: "europe", ops: ["read"], bend: "direct" },
];

const ALL = lucyGraph.map((e) => e.id);
const IDLE = Object.fromEntries(lucyEdges.map((l) => [l.id, "idle" as const]));

// Step 6.1: a small mixed graph, the kind Facebook keeps (people, places, events).
const mixed: Entity[] = [
  { id: "p1", kind: "vertex", variant: "person", at: [19.2, 19.2], label: "A person", priority: 3 },
  { id: "p2", kind: "vertex", variant: "person", at: [19.2, 25], label: "A friend", priority: 3 },
  { id: "place", kind: "vertex", tone: "async", variant: "place", at: [25, 19.2], label: "A café", priority: 3 },
  { id: "event", kind: "vertex", tone: "model", at: [25, 25], label: "A concert", priority: 3 },
];
const mixedEdges: Link[] = [
  { id: "friends", from: "p1", to: "p2", ops: ["read"] },
  { id: "checkin", from: "p1", to: "place", ops: ["read"] },
  { id: "attended", from: "p2", to: "event", ops: ["read"] },
];

// The emigrants query (Example 2-4): born somewhere WITHIN* the United States, living somewhere
// WITHIN* Europe. Lucy's two paths light up.
const BORN_PATH = ["lucy-born", "idaho-usa"];
const LIVES_PATH = ["lucy-lives", "london-england", "england-uk", "uk-europe"];

export const graph: SceneSpec = {
  id: "graph",
  title: "Graph-like data models",
  entities: [...lucyGraph, ...mixed],
  links: [...lucyEdges, ...mixedEdges],
  legend: ["read"],
  steps: [
    step({
      id: "everything",
      lesson: "6.1",
      name: "Graphs",
      title: "When everything connects to everything",
      tag: "setup",
      show: ["p1", "p2", "place", "event"],
      // Every edge is typed and joins a person to something; the café-to-concert edge meant nothing.
      links: { friends: "active", checkin: "active", attended: "active" },
      linkTags: { friends: "friend of", checkin: "checked in", attended: "attended" },
      camera: { focus: ["p1", "p2", "place", "event"] },
      body: [
        "Documents suit trees, and tables handle a few many-to-many links.",
        "Once links dominate the data, a graph fits better: vertices are things, edges are relationships.",
        "One graph can mix kinds of thing, with different kinds of edge between them.",
      ],
      callout: { kind: "key", text: "The more connected your data, the more a graph fits." },
      changed: [{ sign: "+", text: "An example graph of our own: people, a place and an event, linked by different kinds of edge" }],
    }),
    step({
      id: "lucy",
      lesson: "6.2",
      name: "Lucy and Alain",
      title: "Lucy and Alain",
      tag: "setup",
      show: ALL,
      links: { ...IDLE, married: "active", "lucy-born": "active", "alain-born": "active", "lucy-lives": "active", "alain-lives": "active" },
      linkTags: { married: "MARRIED", "lucy-born": "BORN_IN", "lucy-lives": "LIVES_IN" },
      camera: { focus: ALL, phoneFocus: ["lucy", "alain", "idaho", "london", "beaune"], phoneShow: ["cotedor", "bourgogne"] },
      body: [
        "The graph sections share one small example graph (Figure 2-5).",
        "Two people share it: Lucy, from Idaho, and Alain, from Beaune in France. The couple have married and settled in London.",
        "It could come from a social network or a family-history database.",
      ],
      callout: { kind: "key", text: "The graph sections all use this one example." },
      changed: [{ sign: "+", text: "Figure 2-5: two people and the places they belong to" }],
    }),
    step({
      id: "quirks",
      lesson: "6.4",
      name: "Irregular data",
      title: "What graphs express easily",
      tag: "insight",
      show: ALL,
      links: { ...IDLE },
      highlight: ["cotedor", "bourgogne", "idaho", "england", "lucy"],
      tags: { cotedor: "département", bourgogne: "région", idaho: "state", england: "in a country", lucy: "city vs state" },
      camera: { focus: ALL, phoneFocus: ["alain", "beaune", "cotedor", "bourgogne"], phoneShow: ["france"] },
      body: [
        "French places sit in départements and régions; American ones sit in states. England is a country inside a country.",
        "Lucy's home is known to the city, her birthplace only to the state.",
        "A new kind of fact, such as food allergies, is just more vertices and edges.",
      ],
      callout: { kind: "key", text: "Graphs handle irregular structure and extend easily as features arrive." },
      changed: [{ sign: "~", text: "The graph's irregular hierarchies highlighted" }],
    }),
    step({
      id: "cypher",
      lesson: "6.5",
      name: "Cypher",
      title: "Cypher: draw the pattern",
      opLabels: { read: "Traversal" },
      tag: "solution",
      show: ALL,
      links: { ...IDLE, ...Object.fromEntries([...BORN_PATH, ...LIVES_PATH].map((id) => [id, "active" as const])) },
      flows: [...BORN_PATH, ...LIVES_PATH].map((link) => ({ link, op: "read" as const, rate: "rps" })),
      linkTags: { "lucy-born": "BORN_IN", "lucy-lives": "LIVES_IN" },
      tags: { lucy: "matches", usa: "WITHIN*", europe: "WITHIN*" },
      highlight: ["lucy"],
      camera: { focus: ALL, phoneFocus: ["lucy", "idaho", "usa", "london"], phoneShow: ["england", "uk"] },
      body: [
        "Cypher, Neo4j's declarative language, draws the pattern with arrows: (Idaho) -[:WITHIN]-> (USA).",
        "WITHIN*0.. means follow WITHIN zero or more times, like * in a regular expression.",
        "Who was born in the US and lives in Europe? Lucy's two paths match.",
      ],
      callout: { kind: "key", text: "In Cypher you state the path pattern, and the engine chooses how to search for it." },
      changed: [{ sign: "+", text: "The emigrants query lights Lucy's two paths" }],
    }),
  ],
};

export const graphBlock: SceneBlock = {
  scene: graph,
  title: "Graph-like data models",
  covers: ["6.1", "6.2", "6.4", "6.5"],
  featured: true,
  metrics: () => CH2_METRICS,
  source: "book",
  sourceNote: CH2_NOTE,
};
