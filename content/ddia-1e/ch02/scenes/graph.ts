// Scene "graph" (S7; DDIA 1e, ch. 2, Graph-Like Data Models, Property Graphs and The Cypher Query
// Language; lesson.md 6.1, 6.2, 6.4, 6.5). Figure 2-5 on the floor: Lucy's places climb to North
// America, Alain's climb through Côte-d'Or and Bourgogne to France and Europe, and both live in
// London. Cypher lights the path.
import type { Entity, Link, SceneBlock, SceneSpec } from "@/src/scene/types";
import { CH2_METRICS, CH2_NOTE, step } from "./step";

const CYPHER = { book: "ddia-1e", chapter: 2, section: "The Cypher Query Language" };
const PROPS = { book: "ddia-1e", chapter: 2, section: "Property Graphs" };
const GRAPH = { book: "ddia-1e", chapter: 2, section: "Graph-Like Data Models" };

// What each block of the example graph says on hover.
const LUCY_EXPLAIN: Record<string, Entity["explain"]> = {
  lucy: { line: "A woman born in the US, living in London", why: ["Her vertex links to where she was born and now lives.", "Following those links upwards answers questions about regions."], ref: GRAPH },
  alain: { line: "A man born in France, living in London", why: ["He is married to Lucy, shown as an edge between them.", "His places form a differently shaped chain from hers."], ref: GRAPH },
  idaho: { line: "The US state where Lucy was born", why: ["An edge from Lucy points here.", "It links onwards to the country that contains it."], ref: CYPHER },
  usa: { line: "The country that contains the state of Idaho", why: ["Places link to the larger places they sit within.", "Queries follow these links to find everyone born inside it."], ref: CYPHER },
  namerica: { line: "The continent that contains the United States", why: ["It sits at the top of this chain of places.", "Anything inside the country is also inside it."], ref: GRAPH },
  beaune: { line: "The French town where Alain was born", why: ["An edge from Alain points here.", "It sits inside several layers of larger regions."], ref: GRAPH },
  cotedor: { line: "The French département that contains Beaune", why: ["A département is a local area, somewhat like a county.", "It adds a level that Lucy’s chain does not have."], ours: true },
  bourgogne: { line: "The French region that contains Côte-d’Or", why: ["It is a larger area made of départements.", "Graphs cope easily when countries divide land differently."], ref: PROPS },
  france: { line: "The country that contains Alain’s birthplace", why: ["Smaller French places link up to it.", "It links onwards to its continent."], ours: true },
  europe: { line: "The continent holding France and the United Kingdom", why: ["Chains of places from several countries meet here.", "This lets one query ask who was born or lives there."], ours: true },
  london: { line: "The city where Lucy and Alain live", why: ["Both of them have an edge pointing here.", "One vertex is shared rather than copied for each person."], ref: GRAPH },
  england: { line: "The part of the UK containing London", why: ["England is a country inside a larger country.", "The graph can hold that without any special rules."], ref: PROPS },
  uk: { line: "The country that contains England", why: ["It links the London chain up to Europe.", "Queries reach Europe by passing through it."], ref: GRAPH },
};

// Vertex centres (floor cells) are chosen on screen: one column per hierarchy, 110px between rows,
// so every edge runs as one straight line. A vertex is 1.6 cells, so `at` is the centre minus 0.8.
const v = (id: string, label: string, cx: number, cy: number, variant: "person" | "place", priority = 3): Entity => ({
  id, kind: "vertex", tone: variant === "person" ? "compute" : "async", variant, at: [cx - 0.8, cy - 0.8], label, priority, explain: LUCY_EXPLAIN[id],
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
  { id: "p1", kind: "vertex", variant: "person", at: [19.2, 19.2], label: "A person", priority: 3,
    explain: { line: "A person, drawn as one point in a graph", why: ["A graph has vertices (things) and edges (links between them).", "This one links to a friend and to a place."], ref: GRAPH } },
  { id: "p2", kind: "vertex", variant: "person", at: [19.2, 25], label: "A friend", priority: 3,
    explain: { line: "Another person, linked as a friend", why: ["The edge between two people records their friendship.", "They also link to an event they went to."], ref: GRAPH } },
  { id: "place", kind: "vertex", tone: "async", variant: "place", at: [25, 19.2], label: "A café", priority: 3,
    explain: { line: "A place that someone has checked in to", why: ["It is a vertex too, though it is not a person.", "One graph can mix very different kinds of thing."], ref: GRAPH } },
  { id: "event", kind: "vertex", tone: "model", at: [25, 25], label: "A concert", priority: 3,
    explain: { line: "An event that someone went to", why: ["It joins the graph through an edge saying who attended.", "New kinds of thing slot in without redesigning everything."], ref: GRAPH } },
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
// The cypher step's patterns: which edges each traversal walks, and how many people match.
const ALAIN_BORN = ["alain-born", "beaune-cotedor", "cotedor-bourgogne", "bourgogne-france"];
const ALAIN_LIVES = ["alain-lives", "london-england", "england-uk", "uk-europe"];
const walk = (paths: string[], extra: Record<string, "warn" | "cut"> = {}) => ({
  links: { ...IDLE, ...Object.fromEntries(paths.map((id) => [id, "active" as const])), ...extra },
  flows: paths.map((link) => ({ link, op: "read" as const, rate: "rps" })),
});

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
      title: "Your data is now mostly links",
      tag: "setup",
      show: ["p1", "p2", "place", "event"],
      // Every edge is typed and joins a person to something; the café-to-concert edge meant nothing.
      links: { friends: "active", checkin: "active", attended: "active" },
      linkTags: { friends: "friend of", checkin: "checked in", attended: "attended" },
      camera: { focus: ["p1", "p2", "place", "event"] },
      body: [
        "Your profiles now link to places, events and each other, and the links outnumber the records.",
        "Documents suit trees, and tables handle a few many-to-many links; once links dominate, a graph fits better.",
        "Each **vertex** is a thing, and each **edge** is a relationship between two of them.",
        "One graph can mix kinds of thing, as the people, place and event on stage do.",
      ],
      callout: { kind: "key", text: "The more connected your data, the more a graph fits." },
      changed: [{ sign: "+", text: "An example graph of our own: people, a place and an event" }],
    }),
    step({
      id: "lucy",
      lesson: "6.2",
      name: "Lucy and Alain",
      title: "Two of your users: Lucy and Alain",
      tag: "setup",
      show: ALL,
      links: { ...IDLE, married: "active", "lucy-born": "active", "alain-born": "active", "lucy-lives": "active", "alain-lives": "active" },
      linkTags: { married: "MARRIED", "lucy-born": "BORN_IN", "lucy-lives": "LIVES_IN" },
      camera: { focus: ALL, phoneFocus: ["lucy", "alain", "idaho", "london", "beaune"], phoneShow: ["cotedor", "bourgogne"] },
      body: [
        "Take two people your app might hold, from the book's Figure 2-5.",
        "Lucy comes from Idaho, and Alain from Beaune in France.",
        "They have married and settled in London.",
        "How would you store them as a graph?",
      ],
      callout: { kind: "key", text: "The graph sections all use this one example." },
      changed: [{ sign: "+", text: "Figure 2-5: two people and the places they belong to" }],
    }),
    step({
      id: "quirks",
      lesson: "6.4",
      name: "Irregular data",
      title: "Facts that don't fit tidy tables",
      tag: "insight",
      show: ALL,
      links: { ...IDLE },
      highlight: ["cotedor", "bourgogne", "idaho", "england", "lucy"],
      tags: { cotedor: "département", bourgogne: "région", idaho: "state", england: "in a country", lucy: "city vs state" },
      camera: { focus: ALL, phoneFocus: ["alain", "beaune", "cotedor", "bourgogne"], phoneShow: ["france"] },
      body: [
        "French places sit in départements and régions, American ones in states, and England is a country inside a country.",
        "Lucy's home is known to the city, her birthplace only to the state.",
        "A traditional relational schema struggles with that unevenness.",
        "How would you ask such a graph a question?",
      ],
      callout: { kind: "key", text: "Graphs handle irregular structure and extend easily as features arrive." },
      changed: [{ sign: "~", text: "The graph's irregular hierarchies highlighted" }],
    }),
    step({
      id: "cypher",
      lesson: "6.5",
      name: "Cypher",
      title: "Cypher: draw the pattern you want",
      opLabels: { read: "Traversal" },
      tag: "solution",
      show: ALL,
      ...walk([...BORN_PATH, ...LIVES_PATH]),
      linkTags: { "lucy-born": "BORN_IN", "lucy-lives": "LIVES_IN" },
      tags: { lucy: "matches", usa: "WITHIN*", europe: "WITHIN*" },
      highlight: ["lucy"],
      chips: [{ id: "matches", label: "People matching", metric: "cy.one", format: "int" }],
      whatIf: {
        label: "Pattern",
        base: "Born in USA, lives in Europe",
        options: [
          {
            id: "france", label: "Born in France", ref: CYPHER,
            note: "Swap the birth country and the same query shape finds Alain instead: Beaune, Côte-d'Or, Burgundy, France, several WITHIN hops.",
            ...walk([...ALAIN_BORN, ...ALAIN_LIVES]),
            linkTags: { "alain-born": "BORN_IN", "alain-lives": "LIVES_IN" },
            tags: { alain: "matches", france: "WITHIN*", europe: "WITHIN*" },
            highlight: ["alain"],
          },
          {
            id: "uk", label: "Lives in the UK", ref: CYPHER,
            note: "Lucy still matches; the living path now stops one hop sooner, at the United Kingdom.",
            ...walk([...BORN_PATH, ...LIVES_PATH.slice(0, 3)]),
            linkTags: { "lucy-born": "BORN_IN", "lucy-lives": "LIVES_IN" },
            tags: { lucy: "matches", usa: "WITHIN*", uk: "WITHIN*" },
            highlight: ["lucy"],
          },
          {
            id: "onehop", label: "Exactly one WITHIN hop", ref: CYPHER,
            note: "Allow one WITHIN hop and Idaho reaches the USA, but London reaches only England, not Europe. Nobody matches: places nest to different depths, so the hop count must vary.",
            ...walk(["lucy-born", "idaho-usa", "lucy-lives", "london-england"], { "england-uk": "cut" }),
            linkTags: { "lucy-born": "BORN_IN", "lucy-lives": "LIVES_IN" },
            tags: {},
            highlight: [],
            flags: [{ at: "england", text: "One hop ends here", level: "bad" }],
            chips: [{ id: "matches", label: "People matching", metric: "cy.none", format: "int", level: "bad" }],
          },
        ],
      },
      camera: { focus: ALL, phoneFocus: ["lucy", "idaho", "usa", "london"], phoneShow: ["england", "uk"] },
      body: [
        "Your question: who was born in the US and now lives in Europe?",
        "**Cypher**, Neo4j's declarative language, draws the pattern with arrows: (Idaho) -[:WITHIN]-> (USA).",
        "WITHIN*0.. means follow WITHIN zero or more times, like * in a regular expression.",
        "Change the pattern, then allow exactly one hop: how hard is the same question in SQL?",
      ],
      callout: { kind: "key", text: "In Cypher you state the path pattern, and the engine chooses how to search for it." },
      changed: [{ sign: "+", text: "The emigrants query lights Lucy's two paths; switches change the pattern and the hop count" }],
    }),
  ],
};

export const graphBlock: SceneBlock = {
  scene: graph,
  title: "Graph-like data models",
  covers: ["6.1", "6.2", "6.4", "6.5"],
  featured: true,
  metrics: () => ({ ...CH2_METRICS, "cy.one": 1, "cy.none": 0 }),
  source: "book",
  sourceNote: CH2_NOTE,
};
