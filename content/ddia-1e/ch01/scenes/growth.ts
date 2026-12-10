// Scene "When load grows" (DDIA 1e, ch. 1, Scalability and Describing Load; lesson.md 3.1-3.2).
// Steps hold names of metrics, never numbers. Busy levels and p99 come from the simulator (model.ts
// loadNumbers: a client, an app and a database, 97% reads); the slider sets requests per second.
import { LOAD_RANGE, loadNumbers } from "@/src/explainer/model";
import type { Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";

const LOAD = { book: "ddia-1e", chapter: 1, section: "Describing Load" };
const SCALE = { book: "ddia-1e", chapter: 1, section: "Scalability" };

const READ_SHARE = 0.97;

export function growthMetrics(rps: number): Metrics {
  const n = loadNumbers(rps, READ_SHARE);
  return {
    rps, reads: n.readsPerSecond, posts: n.postsPerSecond, "read.share": READ_SHARE,
    "app.util": n.util.app, "db.util": n.util.db, p99: n.p99Ms, over: n.saturated ? 1 : 0,
  };
}

const slider = { id: "rps", label: "Requests per second", min: LOAD_RANGE.rps.min, max: LOAD_RANGE.rps.max, scale: "linear", input: "rps", unit: "requests/s" } as const;

export const growth: SceneSpec = {
  id: "growth",
  title: "When load grows",
  entities: [
    { id: "users", kind: "crowd", at: [-1, 7], label: "Users", priority: 2,
      explain: { line: "Everyone sending requests to the service", why: ["Their requests are the load, meaning the work the system must handle.", "More users or busier users push every part behind them harder."], ref: SCALE } },
    { id: "app", kind: "app_server", at: [4, 3], label: "App", priority: 3,
      explain: { line: "The server running your program’s logic", why: ["It receives each request and asks the database to read or write.", "It sits between users and data so they never touch it directly."], ref: LOAD } },
    { id: "db", kind: "database", at: [12.8, 3], label: "Database", priority: 4,
      explain: { line: "The store that holds all the service’s data", why: ["Every read and write ends up here.", "It runs short of room first, so it is the bottleneck, or tightest point."], ref: LOAD } },
  ],
  links: [
    { id: "in", from: "users", to: "app", ops: ["read", "post"] },
    { id: "db-read", from: "app", to: "db", ops: ["read"], offset: -0.7 },
    { id: "db-write", from: "app", to: "db", ops: ["post"], offset: 0.7 },
  ],
  legend: ["read", "write"],
  steps: [
    {
      id: "question",
      lesson: "3.1",
      name: "A question, not a label",
      title: "What happens when this grows?",
      tag: "setup",
      show: ["users", "app", "db"],
      links: { in: "active", "db-read": "active", "db-write": "active" },
      flows: [{ link: "in", op: "read", rate: "reads" }, { link: "db-read", op: "read", rate: "reads" }, { link: "db-write", op: "write", rate: "posts" }],
      util: { app: "app.util", db: "db.util" },
      stacks: { db: "db.util" },
      flags: [{ at: "db", text: "Over capacity", level: "bad", when: "over" }],
      control: slider,
      chips: [
        { id: "rps", label: "Requests/s", metric: "rps", format: "int" },
        { id: "db", label: "Database busy", metric: "db.util", format: "pct", levelFrom: "db.util" },
        { id: "p99", label: "p99 response time", metric: "p99", format: "ms", levelFrom: "db.util" },
      ],
      camera: { focus: ["users", "app", "db"] },
      body: [
        "This small service handles {rps} requests a second with the database {db.util|pct} busy. Today it is fine.",
        "Drag the load up. Somewhere the database runs out of room and p99 jumps from milliseconds to seconds.",
        "So 'it scales' says nothing on its own. Ask it two ways: keep the machines and see what happens to p99, or keep p99 and ask how many more machines you need.",
      ],
      callout: { kind: "key", text: "**Scalability** is how a system copes with one particular kind of growth." },
      changed: [{ sign: "+", text: "Users, an app and a database" }, { sign: "+", text: "A slider for the load" }],
    },
    {
      id: "parameters",
      lesson: "3.2",
      name: "Load parameters",
      title: "Describe the load in a few numbers",
      tag: "solution",
      show: ["users", "app", "db"],
      links: { in: "active", "db-read": "active", "db-write": "active" },
      flows: [{ link: "in", op: "read", rate: "reads" }, { link: "db-read", op: "read", rate: "reads" }, { link: "db-write", op: "write", rate: "posts" }],
      util: { app: "app.util", db: "db.util" },
      tags: { users: "{rps} requests/s" },
      linkTags: { "db-read": "97% reads", "db-write": "3% writes" },
      chips: [
        { id: "reads", label: "Reads/s", metric: "reads", format: "int" },
        { id: "posts", label: "Writes/s", metric: "posts", format: "int" },
        { id: "share", label: "Share that are reads", metric: "read.share", format: "pct" },
      ],
      camera: { focus: ["users", "app", "db"] },
      body: [
        "Before asking about growth, pin down today's load. Here, {rps} requests a second, {read.share|pct} of them reads.",
        "Those are this system's **load parameters**: the database is the bottleneck, and reads and writes are what it does.",
        "A different system has different ones: users online at once in a chat room, or the hit rate of a cache.",
      ],
      callout: { kind: "key", text: "Pick the few numbers that drive your bottleneck." },
      changed: [{ sign: "~", text: "The load is split into reads and writes" }, { sign: "−", text: "The slider: the load is back to today's" }],
    },
  ],
};

export const growthBlock: SceneBlock = {
  scene: growth,
  title: "When load grows",
  covers: ["3.1", "3.2"],
  metrics: growthMetrics,
  slider: 4000,
  base: 4000,
};
