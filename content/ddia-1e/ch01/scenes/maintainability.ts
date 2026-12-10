// Scene "Maintainability" (DDIA 1e, ch. 1, Maintainability; lesson.md steps 4.1 to 4.4). It reuses the
// composite system from datasystems.ts. Steps hold metric names; the numbers are in
// `maintainabilityMetrics`: counts of the book's own lists, or sums over the drawn links.
import type { Entity, Link, Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";

const THINKING = { book: "ddia-1e", chapter: 1, section: "Thinking About Data Systems" };
const MAINT = { book: "ddia-1e", chapter: 1, section: "Maintainability" };
const OPS = { book: "ddia-1e", chapter: 1, section: "Operability: Making Life Easy for Operations" };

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
  { id: "client", kind: "client", at: [-2.6, 5.0], label: "A user", priority: 2,
    explain: { line: "Someone relying on the system day after day", why: ["Their needs keep changing long after the first release.", "The team must keep serving them while changing what lies behind."], ref: MAINT } },
  { id: "api", kind: "app_server", at: [3.4, 5.4], label: "API", priority: 4,
    explain: { line: "The single front door in front of the tools", why: ["An API is the set of requests a program agrees to accept.", "It can hide messy details, so other parts need not know them."], ref: THINKING } },
  { id: "db", kind: "database", at: [2.92, -3.24], label: "Database", priority: 3,
    explain: { line: "The main, lasting store of the system’s data", why: ["It keeps the records everything else is built from.", "Someone must look after it for as long as the system lives."], ours: true } },
  { id: "cache", kind: "cache", at: [10.68, 5.4], label: "Cache", priority: 3,
    explain: { line: "A fast store of recently used answers", why: ["It saves the database from repeating the same work.", "The application’s own code keeps it in step with the database."], ref: THINKING } },
  { id: "index", kind: "database", tone: "async", variant: "search", at: [-1.1, 9.9], label: "Search index", priority: 3,
    explain: { line: "The tool that answers keyword searches", why: ["It keeps its own copy of data, arranged for searching.", "The application’s code must keep that copy up to date."], ref: THINKING } },
  { id: "queue", kind: "queue", at: [2.4, 13.8], label: "Message queue", priority: 3,
    explain: { line: "A waiting line for jobs to do later", why: ["It passes messages from one part of the system to another.", "This lets slow work happen later."], ref: THINKING } },
];

// Operability is about watching and servicing the boxes, so it has its own layout: the five boxes in
// a row under Monitoring, each wired to it.
const opsEntities: Entity[] = [
  { id: "o-db", kind: "database", at: [3, 13], label: "Database", priority: 3,
    explain: { line: "The main data store, watched by the team", why: ["It reports its health so problems show up early.", "The team needs to patch and back it up safely."], ref: OPS } },
  { id: "o-index", kind: "database", tone: "async", variant: "search", at: [5.5, 10.5], label: "Search index", priority: 3,
    explain: { line: "The search tool, watched like every other part", why: ["It sends health signals to the monitoring system.", "Good visibility here saves guesswork when searches go wrong."], ref: OPS } },
  { id: "o-api", kind: "app_server", at: [8, 8], label: "API", priority: 4,
    explain: { line: "The front door servers, watched for trouble", why: ["They report how requests are going.", "Problems that users would feel often show up here."], ref: OPS } },
  { id: "o-queue", kind: "queue", scale: 0.7, at: [10.4, 6], label: "Message queue", priority: 3,
    explain: { line: "The job queue, watched for growing backlogs", why: ["It reports its state to monitoring.", "A line that keeps growing means jobs arrive faster than they finish."], ours: true } },
  { id: "o-cache", kind: "cache", at: [14.2, 2], label: "Cache", priority: 3,
    explain: { line: "The fast store that needs routine upkeep", why: ["It reports its health like the other parts.", "The team can drain it, meaning stop its traffic, then update it safely."], ours: true } },
  { id: "monitor", kind: "app_server", variant: "monitor", tone: "neutral", at: [3.5, 3.5], label: "Monitoring", priority: 4,
    explain: { line: "The system that collects health signals and raises alerts", why: ["It gathers readings from every part into one view.", "It tells people about trouble before users have to."], ref: OPS } },
  { id: "ops", kind: "author", at: [10.2, -1.6], label: "Operations", priority: 3,
    explain: { line: "The team that keeps the system running", why: ["They respond to alerts, apply fixes and plan ahead.", "A system that makes routine tasks easy leaves them time for harder ones."], ref: OPS } },
];
const opsBoxes = ["o-db", "o-index", "o-api", "o-queue", "o-cache"];
const opsCast = [...opsBoxes, "monitor", "ops"];
const opsLinks: Link[] = [
  ...opsBoxes.map((id): Link => ({ id: `m-${id}`, from: id, to: "monitor", ops: ["metrics"], bend: "direct" })),
  { id: "alert", from: "monitor", to: "ops", ops: ["alert"], bend: "direct" },
  { id: "patch", from: "ops", to: "o-cache", ops: ["patch"], bend: "direct" },
];
const watching = Object.fromEntries(opsBoxes.map((id) => [`m-${id}`, "async" as const]));
const signals = opsBoxes.map((id) => ({ link: `m-${id}`, op: "reply" as const, rate: "rps" }));

const starLinks: Link[] = [
  { id: "c-api", from: "client", to: "api", ops: ["read", "write"] },
  { id: "api-db", from: "api", to: "db", ops: ["read", "write"] },
  { id: "api-cache", from: "api", to: "cache", ops: ["read"] },
  { id: "api-index", from: "api", to: "index", ops: ["search"], offset: -0.3, bend: "y" },
  { id: "api-queue", from: "api", to: "queue", ops: ["write"], offset: 0.5 },
];

const meshLinks: Link[] = [
  { id: "db-cache", from: "db", to: "cache", ops: ["read"] },
  { id: "db-index", from: "db", to: "index", ops: ["read"] },
  { id: "db-queue", from: "db", to: "queue", ops: ["read"], offset: 1.4 },
  { id: "cache-index", from: "cache", to: "index", ops: ["read"], offset: -0.9, bend: "y" },
  { id: "cache-queue", from: "cache", to: "queue", ops: ["read"] },
  { id: "index-queue", from: "index", to: "queue", ops: ["read"], bend: "y" },
];
// Outward ripple links from Search index when a requirement change propagates in a tangled mesh.
const rippleLinks: Link[] = [
  { id: "idx-api", from: "index", to: "api", ops: ["change"], offset: -0.3, bend: "x" },
  { id: "idx-db", from: "index", to: "db", ops: ["change"] },
  { id: "idx-cache", from: "index", to: "cache", ops: ["change"], bend: "x" },
  { id: "idx-queue", from: "index", to: "queue", ops: ["change"], bend: "y" },
];
const all = ["client", "api", "db", "cache", "index", "queue"];
// The comparison panes count links between the five boxes only, so they leave the user out.
const boxes = all.filter((id) => id !== "client");
const starActive = { "c-api": "active", "api-db": "active", "api-cache": "active", "api-index": "active", "api-queue": "active" } as const;
const tangled = Object.fromEntries(meshLinks.map((l) => [l.id, "warn" as const]));

export const maintainability: SceneSpec = {
  id: "maintainability",
  title: "Maintainability",
  entities: [...maintEntities, ...opsEntities],
  links: [...starLinks, ...meshLinks, ...rippleLinks, ...opsLinks],
  legend: ["read", "write", "fanout", "reply"],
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
      chips: [
        { id: "work", label: "Kinds of maintenance work", metric: "work.kinds", format: "int" },
        { id: "principles", label: "Principles to guard against legacy", metric: "principles", format: "int" },
      ],
      timeline: {
        title: "Where the cost goes over a system's life (illustration)",
        rows: [
          { label: "Building it", segs: [{ text: "build", value: 1, tone: "net" }] },
          {
            label: "Keeping it going",
            segs: ["bug fixes", "operation", "failures", "new platforms", "new uses", "tech debt", "features"].map((text) => ({ text, value: 0.6, tone: "work" as const })),
          },
        ],
      },
      camera: { focus: all, phoneFocus: ["api", "cache"] },
      body: [
        "The system is live. Now the work begins: fixing bugs, keeping it running, investigating failures and moving to new platforms.",
        "Add new use cases, repay technical debt and ship features, and that is {work.kinds} kinds of work.",
        "Few people enjoy a legacy system. Three habits keep this one from becoming legacy for the next person.",
      ],
      callout: { kind: "key", text: "Design now to cut the pain of maintenance later." },
      changed: [{ sign: "+", text: "The cost of keeping it going" }],
    },
    {
      id: "operability",
      lesson: "4.2",
      name: "Operability",
      title: "Make routine work easy for operations",
      tag: "solution",
      show: opsCast,
      links: { ...watching, alert: "active" },
      flows: [...signals, { link: "alert", op: "reply", rate: "rps" }],
      util: {},
      opLabels: { reply: "Health signal", write: "Patch" },
      panes: [
        {
          label: "1 · Alert",
          show: opsCast,
          links: { ...watching, alert: "warn" },
          flows: [{ link: "m-o-cache", op: "reply", rate: "rps" }, { link: "alert", op: "reply", rate: "rps" }],
          util: {},
          flags: [{ at: "o-cache", text: "Needs a patch", level: "warn" }],
          phoneFocus: ["monitor", "ops", "o-cache"],
        },
        {
          label: "2 · Drain",
          show: opsCast,
          links: { ...watching, "m-o-cache": "off" },
          flows: signals.slice(0, 4),
          util: {},
          flags: [{ at: "o-cache", text: "Drained: no traffic", level: "warn" }],
          phoneFocus: ["o-cache", "o-queue"],
        },
        {
          label: "3 · Patch",
          show: opsCast,
          links: { ...watching, patch: "active" },
          flows: [{ link: "patch", op: "write", rate: "rps" }],
          util: {},
          tags: { "o-cache": "patched" },
          phoneFocus: ["ops", "o-cache"],
        },
      ],
      chips: [{ id: "duties", label: "Duties of an operations team", metric: "duties", format: "int" }],
      camera: { focus: opsCast, phoneFocus: ["monitor", "ops", "o-cache"] },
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
        "Tangled, every box talks to every other: {mesh.links} links. Behind one API, each talks only to the API: {star.links}.",
        "Both views are our illustration. The book's examples: a high-level language hides machine code and registers; SQL hides storage, concurrency and crash recovery.",
      ],
      callout: { kind: "key", text: "Simplicity comes from removing accidental complexity, mainly through good abstractions." },
      changed: [{ sign: "−", text: "{mesh.links} direct links" }, { sign: "+", text: "One API in front of the four tools" }],
      panes: [
        {
          label: "Tangled (illustration)",
          show: boxes,
          links: { ...starActive, ...tangled },
          flows: [],
          util: {},
          queueFill: { queue: 3 },
          flags: [{ at: "db", text: "Big ball of mud", level: "bad" }],
        },
        {
          label: "Behind one API (illustration)",
          show: boxes,
          links: { ...starActive },
          flows: [
            { link: "api-db", op: "read", rate: "rps" },
            { link: "api-cache", op: "read", rate: "rps" },
            { link: "api-queue", op: "write", rate: "rps" },
          ],
          util: {},
          queueFill: { queue: 2 },
          flags: [],
          tags: { api: "one door in" },
        },
      ],
    },
    {
      id: "evolve",
      lesson: "4.4",
      name: "Evolvability",
      title: "Requirements change. Can the system?",
      tag: "recap",
      opLabels: { fanout: "Change ripple" },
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
          show: boxes,
          links: {
            "api-db": "idle",
            "api-cache": "idle",
            "api-queue": "idle",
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
          show: boxes,
          links: { "api-db": "active", "api-cache": "active", "api-queue": "active", "api-index": "async" },
          flows: [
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
