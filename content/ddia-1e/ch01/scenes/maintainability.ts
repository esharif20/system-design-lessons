// Scene "Maintainability" (DDIA 1e, ch. 1, Maintainability; lesson.md steps 4.1 to 4.4). It reuses the
// composite system from datasystems.ts. Steps hold metric names; the numbers are in
// `maintainabilityMetrics`: counts of the book's own lists, or sums over the drawn links.
import type { Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";
import { compositeEntities, compositeLinks } from "./datasystems";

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

const meshLinks = [
  { id: "db-cache", from: "db", to: "cache", ops: ["read"] },
  { id: "db-index", from: "db", to: "index", ops: ["read"] },
  { id: "db-queue", from: "db", to: "queue", ops: ["read"] },
  { id: "cache-index", from: "cache", to: "index", ops: ["read"] },
  { id: "cache-queue", from: "cache", to: "queue", ops: ["read"] },
  { id: "index-queue", from: "index", to: "queue", ops: ["read"] },
];
const all = ["client", "api", "db", "cache", "index", "queue"];
const starActive = { "c-api": "active", "api-db": "active", "api-cache": "active", "api-index": "active", "api-queue": "active" } as const;
const tangled = Object.fromEntries(meshLinks.map((l) => [l.id, "active" as const]));

export const maintainability: SceneSpec = {
  id: "maintainability",
  title: "Maintainability",
  entities: compositeEntities,
  links: [...compositeLinks, ...meshLinks],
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
      flows: [{ link: "c-api", op: "read", rate: "rps" }],
      util: {},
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
      show: all,
      links: { ...starActive },
      flows: [{ link: "c-api", op: "read", rate: "rps" }],
      util: {},
      tags: { api: "dashboard and defaults", db: "can be drained", cache: "automation hooks", queue: "no surprises" },
      chips: [{ id: "duties", label: "Duties of an operations team", metric: "duties", format: "int" }],
      camera: { focus: all, phoneFocus: ["api", "db", "cache"] },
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
        "Both panes are our illustration. The book's examples: a high-level language hides machine code and registers; SQL hides storage, concurrency and crash recovery.",
      ],
      callout: { kind: "key", text: "Simplicity comes from removing accidental complexity, mainly through good abstractions." },
      changed: [{ sign: "−", text: "{mesh.links} direct links" }, { sign: "+", text: "One API in front of the four tools" }],
      panes: [
        {
          label: "Tangled (illustration)",
          show: all,
          links: { ...starActive, ...tangled },
          flows: [],
          util: {},
          flags: [{ at: "api", text: "Big ball of mud", level: "bad" }],
        },
        {
          label: "Behind one API (illustration)",
          show: all,
          links: { ...starActive },
          flows: [{ link: "c-api", op: "read", rate: "rps" }],
          util: {},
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
          links: { ...starActive, ...tangled },
          flows: [{ link: "api-index", op: "fanout", rate: "rps", fanout: "touched.tangled" }, { link: "cache-index", op: "fanout", rate: "rps", fanout: "touched.tangled" }],
          util: {},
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
          links: { ...starActive },
          flows: [],
          util: {},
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
