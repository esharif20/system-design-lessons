// Scene "Maintainability" (DDIA 1e, ch. 1, Maintainability; lesson.md steps 4.1 to 4.4). It reuses the
// composite system from datasystems.ts. Steps hold metric names; the numbers are in
// `maintainabilityMetrics`: counts of the book's own lists, or sums over the drawn links.
import type { Entity, Link, Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";

const BOXES = 5; // API, database, cache, search index, queue
// Every box wired to every other: n(n-1)/2. Behind one API each box has one link, to the API.
const MESH = (BOXES * (BOXES - 1)) / 2;
const STAR = BOXES - 1;

export const maintainabilityMetrics: Metrics = {
  rps: 600, // example request rate: it sets how many packets are drawn and is never shown as a number
  "work.kinds": 7, // the book's list: bugs, keeping it running, failures, platforms, use cases, debt, features
  principles: 3, // operability, simplicity, evolvability
  duties: 10, // the book's list of ten things an operations team does, "and more"
  "mesh.links": MESH,
  "star.links": STAR,
  "touched.tangled": BOXES, // a change to the index ripples through every box it touches
  "touched.clean": 1,
};

// Compact wide-aspect layout of the composite system so blocks stay large and legible inside
// half-height stacked split panes (simplicity and evolvability) as well as full-stage steps.
const maintEntities: Entity[] = [
  { id: "client", kind: "client", at: [-7.4, 4.8], label: "A user", priority: 2 },
  { id: "api", kind: "app_server", at: [3.4, 5.4], label: "API", priority: 4 },
  { id: "db", kind: "database", at: [2.8, -5.4], label: "Database", priority: 3 },
  { id: "cache", kind: "cache", at: [12.5, 5.4], label: "Cache", priority: 3 },
  { id: "index", kind: "database", tone: "async", variant: "search", at: [10, 9.5], label: "Search index", priority: 3 },
  { id: "queue", kind: "queue", at: [2.4, 13], label: "Message queue", priority: 3 },
  { id: "monitor", kind: "app_server", variant: "monitor", tone: "neutral", scale: 0.85, at: [12.65, -5.25], label: "Monitoring", priority: 3 },
];

const starLinks: Link[] = [
  { id: "c-api", from: "client", to: "api", ops: ["read", "write"] },
  { id: "api-db", from: "api", to: "db", ops: ["read", "write"] },
  { id: "api-cache", from: "api", to: "cache", ops: ["read"], offset: -0.5 },
  { id: "api-index", from: "api", to: "index", ops: ["search"], offset: 0.5 },
  { id: "api-queue", from: "api", to: "queue", ops: ["write"] },
];

const meshLinks: Link[] = [
  { id: "db-cache", from: "db", to: "cache", ops: ["read"] },
  { id: "db-index", from: "db", to: "index", ops: ["read"] },
  { id: "db-queue", from: "db", to: "queue", ops: ["read"] },
  { id: "cache-index", from: "cache", to: "index", ops: ["read"] },
  { id: "cache-queue", from: "cache", to: "queue", ops: ["read"] },
  { id: "index-queue", from: "index", to: "queue", ops: ["read"] },
];
// Outward ripple links from Search index when a requirement change propagates in a tangled mesh.
const rippleLinks: Link[] = [
  { id: "idx-api", from: "index", to: "api", ops: ["change"] },
  { id: "idx-db", from: "index", to: "db", ops: ["change"] },
  { id: "idx-cache", from: "index", to: "cache", ops: ["change"] },
  { id: "idx-queue", from: "index", to: "queue", ops: ["change"] },
];
const monitorLinks: Link[] = [
  { id: "m-db", from: "db", to: "monitor", ops: ["metrics"] },
  { id: "m-cache", from: "cache", to: "monitor", ops: ["metrics"] },
];
const all = ["client", "api", "db", "cache", "index", "queue"];
const starActive = { "c-api": "active", "api-db": "active", "api-cache": "active", "api-index": "active", "api-queue": "active" } as const;
const tangled = Object.fromEntries(meshLinks.map((l) => [l.id, "warn" as const]));

export const maintainability: SceneSpec = {
  id: "maintainability",
  title: "Maintainability",
  entities: maintEntities,
  links: [...starLinks, ...meshLinks, ...rippleLinks, ...monitorLinks],
  legend: ["read", "write", "fanout"],
  steps: [
    {
      id: "after",
      lesson: "4.1",
      name: "After launch",
      title: "Most of the cost comes after launch",
      tag: "problem",
      show: all,
      links: { ...starActive },
      flows: [
        { link: "c-api", op: "read", rate: "rps" },
        { link: "api-cache", op: "read", rate: "rps" },
        { link: "api-db", op: "write", rate: "rps" },
        { link: "api-queue", op: "write", rate: "rps" },
      ],
      util: {},
      queueFill: { queue: 3 },
      flags: [
        { at: "api", text: "Bug fixes, new features", level: "warn" },
        { at: "db", text: "Technical debt", level: "warn" },
        { at: "queue", text: "A new platform", level: "warn" },
      ],
      chips: [
        { id: "work", label: "Kinds of maintenance work", metric: "work.kinds", format: "int" },
        { id: "principles", label: "Principles to guard against legacy", metric: "principles", format: "int" },
      ],
      camera: { focus: all, phoneFocus: ["api", "db", "queue"] },
      body: [
        "The system is live. Now the work begins: fixing bugs, keeping it running, investigating failures and moving to new platforms.",
        "Add new use cases, repay technical debt and ship features, and that is {work.kinds} kinds of work.",
        "Few people enjoy a legacy system. Three habits keep this one from becoming legacy for the next person.",
      ],
      callout: { kind: "key", text: "Design now to cut the pain of maintenance later." },
      changed: [{ sign: "+", text: "Maintenance work on every box" }],
    },
    {
      id: "operability",
      lesson: "4.2",
      name: "Operability",
      title: "Make routine work easy for operations",
      tag: "solution",
      show: [...all, "monitor"],
      links: { ...starActive, "m-db": "async", "m-cache": "async" },
      flows: [
        { link: "c-api", op: "read", rate: "rps" },
        { link: "api-db", op: "read", rate: "rps" },
        { link: "api-cache", op: "read", rate: "rps" },
        { link: "api-queue", op: "write", rate: "rps" },
        { link: "m-db", op: "reply", rate: "rps" },
        { link: "m-cache", op: "reply", rate: "rps" },
      ],
      util: {},
      queueFill: { queue: 2 },
      highlight: ["monitor"],
      tags: { api: "dashboard and defaults", db: "can be drained", cache: "automation hooks", queue: "no surprises" },
      chips: [{ id: "duties", label: "Duties of an operations team", metric: "duties", format: "int" }],
      camera: { focus: [...all, "monitor"], phoneFocus: ["monitor", "api", "db", "cache"] },
      body: [
        "Operations watch health, trace problems, apply patches, plan capacity and run deployments.",
        "They also keep it secure, track how systems interact, move platforms, write down processes and keep what they learn.",
        "Visible dashboards, safe defaults and a node that can be drained make those duties routine.",
        "Routine work stays easy, so people have time for the hard problems.",
      ],
      callout: { kind: "good", text: "Make routine tasks easy so people can do the hard ones." },
      changed: [{ sign: "+", text: "Monitoring, automation hooks and sane defaults" }, { sign: "~", text: "Routine toil falls" }],
    },
    {
      id: "simplicity",
      lesson: "4.3",
      name: "Simplicity",
      title: "Remove complexity that is not the problem's",
      tag: "insight",
      show: all,
      links: {},
      flows: [],
      util: {},
      chips: [
        { id: "mesh", label: "Links to understand: tangled (illustration)", metric: "mesh.links", format: "int", level: "bad" },
        { id: "star", label: "Links to understand: behind one API (illustration)", metric: "star.links", format: "int" },
      ],
      camera: { focus: all, phoneFocus: ["api", "db", "cache"] },
      body: [
        "Complexity slows everyone down, raises cost and hides bugs.",
        "On the left every box talks to every other: {mesh.links} links. On the right each talks only to the API: {star.links}.",
        "The two panes are our illustration, not the book's. Its examples are SQL and high-level languages: one interface hiding storage, concurrency and crash recovery.",
      ],
      callout: { kind: "key", text: "Simplicity comes from removing accidental complexity, mainly through good abstractions." },
      changed: [{ sign: "−", text: "{mesh.links} direct links" }, { sign: "+", text: "One API in front of the four tools" }],
      panes: [
        {
          label: "Tangled (illustration)",
          show: all,
          links: { ...starActive, ...tangled },
          flows: [{ link: "c-api", op: "read", rate: "rps" }],
          util: {},
          queueFill: { queue: 3 },
          flags: [{ at: "api", text: "Big ball of mud", level: "bad" }],
        },
        {
          label: "Behind one API (illustration)",
          show: all,
          links: { ...starActive },
          flows: [
            { link: "c-api", op: "read", rate: "rps" },
            { link: "api-db", op: "read", rate: "rps" },
            { link: "api-cache", op: "read", rate: "rps" },
            { link: "api-queue", op: "write", rate: "rps" },
          ],
          util: {},
          queueFill: { queue: 2 },
          flags: [],
          tags: { api: "one clean interface" },
        },
      ],
    },
    {
      id: "evolve",
      lesson: "4.4",
      name: "Evolvability",
      title: "Requirements change. Can the system?",
      tag: "recap",
      show: all,
      links: {},
      flows: [],
      util: {},
      chips: [
        { id: "tangled", label: "Boxes a change touches: tangled (illustration)", metric: "touched.tangled", format: "int", level: "bad" },
        { id: "clean", label: "Boxes a change touches: behind one API (illustration)", metric: "touched.clean", format: "int" },
      ],
      camera: { focus: all, phoneFocus: ["api", "index", "queue"] },
      body: [
        "A new requirement arrives: change how search works.",
        "In the tangled system the change ripples through every box that talks to the index. Behind one API it touches one box.",
        "Agile habits such as tests and refactoring usually work on a few files. The book looks for that same agility across a whole data system.",
      ],
      callout: { kind: "key", text: "Simple systems with clean abstractions are easier to change." },
      changed: [{ sign: "+", text: "A new requirement for the index" }, { sign: "~", text: "The change touches {touched.clean} box, not {touched.tangled}" }],
      panes: [
        {
          label: "Tangled (illustration)",
          show: all,
          links: {
            "c-api": "idle",
            "api-db": "idle",
            "api-cache": "idle",
            "api-queue": "idle",
            "db-cache": "idle",
            "db-queue": "idle",
            "cache-queue": "idle",
            "idx-api": "warn",
            "idx-db": "warn",
            "idx-cache": "warn",
            "idx-queue": "warn",
          },
          flows: [
            { link: "idx-api", op: "fanout", rate: "rps" },
            { link: "idx-db", op: "fanout", rate: "rps" },
            { link: "idx-cache", op: "fanout", rate: "rps" },
            { link: "idx-queue", op: "fanout", rate: "rps" },
          ],
          util: {},
          highlight: ["api", "db", "cache", "index", "queue"],
          queueFill: { queue: 3 },
          flags: [
            { at: "api", text: "Touched", level: "bad" },
            { at: "db", text: "Touched", level: "bad" },
            { at: "cache", text: "Touched", level: "bad" },
            { at: "index", text: "The change", level: "bad" },
            { at: "queue", text: "Touched", level: "bad" },
          ],
        },
        {
          label: "Behind one API (illustration)",
          show: all,
          links: { "c-api": "active", "api-db": "active", "api-cache": "active", "api-queue": "active", "api-index": "async" },
          flows: [
            { link: "c-api", op: "read", rate: "rps" },
            { link: "api-db", op: "read", rate: "rps" },
            { link: "api-cache", op: "read", rate: "rps" },
            { link: "api-queue", op: "write", rate: "rps" },
          ],
          util: {},
          highlight: ["index"],
          queueFill: { queue: 2 },
          flags: [{ at: "index", text: "The only box that changes", level: "warn" }],
        },
      ],
    },
  ],
};

export const maintainabilityBlock: SceneBlock = {
  scene: maintainability,
  title: "Maintainability",
  covers: ["4.1", "4.2", "4.3", "4.4"],
  metrics: (): Metrics => maintainabilityMetrics,
};
