// Scene "Thinking about data systems" (DDIA 1e, ch. 1, Thinking About Data Systems and Summary;
// lesson.md steps 1.1, 1.2 and 5.1). One composite system (database, cache, search index and queue
// behind one API) that maintainability.ts reuses. Steps hold metric names; the numbers are in
// `datasystemsMetrics`: book facts, counts of the book's own lists, or examples marked in their label.
import type { Entity, Link, Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";

const SUMMARY = { book: "ddia-1e", chapter: 1, section: "Summary" };
const THINKING = { book: "ddia-1e", chapter: 1, section: "Thinking About Data Systems" };

// The cast shared with maintainability.ts. Positions are floor cells; hidden entities are not drawn.
export const compositeEntities: Entity[] = [
  { id: "client", kind: "client", at: [-3.6, 5.2], label: "A user", priority: 2,
    explain: { line: "Someone using your app and waiting for answers", why: ["They send requests, such as saving or looking up something.", "They see one service, not the separate tools behind it."], ref: THINKING } },
  { id: "api", kind: "app_server", at: [2.8, 4.8], label: "API", priority: 4,
    explain: { line: "The single front door to your whole service", why: ["An API is the set of requests a program agrees to accept.", "Your code here decides which tool handles each request.", "Users never need to know how the tools are wired together."], ref: THINKING } },
  { id: "db", kind: "database", at: [3.2, -3], label: "Database", priority: 3,
    explain: { line: "The main, lasting store of your data", why: ["It keeps data safely, even after the machines restart.", "The other tools hold copies or pending work that come from it."], ref: THINKING } },
  { id: "cache", kind: "cache", at: [11, 4.8], label: "Cache", priority: 3,
    explain: { line: "A small, fast store of recently used answers", why: ["It keeps results in memory, so repeat reads skip the database.", "The application code must keep these copies up to date."], ref: THINKING } },
  { id: "index", kind: "database", tone: "async", variant: "search", at: [-1.7, 9.3], label: "Search index", priority: 3,
    explain: { line: "A store arranged for finding things by keyword", why: ["It answers searches that a plain database would handle slowly.", "It holds a copy of the data, updated when the data changes."], ref: THINKING } },
  { id: "queue", kind: "queue", at: [1.8, 13.7], label: "Message queue", priority: 3,
    explain: { line: "A waiting line for jobs to do later", why: ["The API drops slow jobs here instead of doing them at once.", "That way the user is not kept waiting for them."], ours: true } },
  { id: "worker", kind: "app_server", variant: "worker", scale: 0.78, at: [8.72, 13.52], label: "Worker", priority: 2,
    explain: { line: "A background program that carries out queued jobs", why: ["It takes jobs from the queue and runs them one by one.", "Users do not wait on it directly."], ours: true } },
];

export const compositeLinks: Link[] = [
  { id: "c-api", from: "client", to: "api", ops: ["read", "write"] },
  { id: "api-db", from: "api", to: "db", ops: ["read"] },
  // Reads and searches, and (Figure 1-1) the application code's updates after a write: one link to
  // each tool, its packets showing both.
  { id: "api-cache", from: "api", to: "cache", ops: ["read", "write"], offset: -0.5 },
  { id: "api-index", from: "api", to: "index", ops: ["read", "write"], offset: -0.7, bend: "y" },
  { id: "api-queue", from: "api", to: "queue", ops: ["write"], offset: 0.3 },
  { id: "q-worker", from: "queue", to: "worker", ops: ["write"] },
];

export const datasystemsMetrics: Metrics = {
  rps: 600, // example request rate: it sets how many packets are drawn and is never shown as a number
  tools: 4, // database, cache, search index, message queue: Figure 1-1's components
  lenses: 3, // reliability, scalability, maintainability
  "util.normal": 0.45, // examples for the scalability pane: traffic doubles, the API runs twice as busy
  "util.doubled": 0.9,
  "hardware.kinds": 3, // hardware, software and human faults
  "load.parts": 3, // ideas: describe load, describe performance, ways of coping
  "care.parts": 3, // operability, simplicity, evolvability
  // Examples for the recap's three lenses (ours, not the book's): the cache answers 80% of reads, so
  // losing it sends five times the reads to the database; ten times the traffic on an API that runs
  // 14% busy today; and a new field that the database, search index, cache and worker must all learn.
  "lens.dbReads": 5,
  "lens.served": 1,
  "lens.load": 10,
  "lens.apiUtil": 1.4,
  "lens.queue": 5,
  "lens.touched": 4,
};

export const datasystems: SceneSpec = {
  id: "datasystems",
  title: "Thinking about data systems",
  entities: compositeEntities,
  links: compositeLinks,
  legend: ["read", "write", "reply", "fail"],
  steps: [
    {
      id: "api",
      lesson: "1.1",
      name: "One request",
      title: "Your app gets its first request",
      tag: "setup",
      show: ["client", "api"],
      ghost: ["api"],
      links: { "c-api": "active" },
      flows: [{ link: "c-api", op: "read", rate: "rps" }],
      util: {},
      chips: [],
      camera: { focus: ["client", "api"], phoneFocus: ["client", "api"] },
      body: [
        "You're building the backend for a new app. A user taps a button, and one request arrives at your API.",
        "To answer it, the API must keep data, find it again fast, search it and put slow work aside. What will that take?",
      ],
      callout: { kind: "key", text: "An API is the front door. The work happens in whatever sits behind it." },
      changed: [{ sign: "+", text: "A user and your API, still empty" }],
    },
    {
      id: "stitched",
      lesson: "1.1",
      name: "Four tools",
      title: "No single tool does it all, so you stitch four together",
      tag: "problem",
      show: ["client", "api", "db", "cache", "index", "queue", "worker"],
      // Drawn as the book's Figure 1-1: the cache first, misses and writes to the database, searches to
      // the index, slow jobs to the queue, and the application code carrying each change on to the
      // cache and the index.
      links: {
        "c-api": "active",
        "api-cache": "active",
        "api-db": "active",
        "api-index": "active",
        "api-queue": "active",
        "q-worker": "active",
      },
      flows: [
        { link: "c-api", op: "read", rate: "rps" },
        { link: "api-cache", op: "read", rate: "rps" },
        { link: "api-cache", op: "write", rate: "rps", speed: 0.7 },
        { link: "api-db", op: "write", rate: "rps" },
        { link: "api-index", op: "read", rate: "rps" },
        { link: "api-index", op: "write", rate: "rps", speed: 0.7 },
        { link: "api-queue", op: "write", rate: "rps" },
        { link: "q-worker", op: "write", rate: "rps", speed: 0.7 },
      ],
      util: {},
      queueFill: { queue: 3 },
      panes: [
        {
          label: "1 · A read",
          show: ["client", "api", "db", "cache", "index", "queue", "worker"],
          links: { "c-api": "active", "api-cache": "active", "api-db": "active", "api-index": "idle", "api-queue": "idle", "q-worker": "idle" },
          flows: [{ link: "c-api", op: "read", rate: "rps" }, { link: "api-cache", op: "read", rate: "rps" }, { link: "api-db", op: "read", rate: "rps", speed: 0.7 }],
          util: {},
          tags: { cache: "tried first", db: "on a miss" },
          phoneFocus: ["api", "cache", "db"],
        },
        {
          label: "2 · A write",
          show: ["client", "api", "db", "cache", "index", "queue", "worker"],
          links: { "c-api": "active", "api-cache": "active", "api-db": "active", "api-index": "active", "api-queue": "idle", "q-worker": "idle" },
          flows: [{ link: "c-api", op: "write", rate: "rps" }, { link: "api-db", op: "write", rate: "rps" }, { link: "api-cache", op: "write", rate: "rps", speed: 0.7 }, { link: "api-index", op: "write", rate: "rps", speed: 0.7 }],
          util: {},
          tags: { db: "saved here", cache: "then updated", index: "then updated" },
          phoneFocus: ["api", "cache", "db"],
        },
        {
          label: "3 · A slow job",
          show: ["client", "api", "db", "cache", "index", "queue", "worker"],
          links: { "c-api": "active", "api-cache": "idle", "api-db": "idle", "api-index": "idle", "api-queue": "active", "q-worker": "active" },
          flows: [{ link: "c-api", op: "write", rate: "rps" }, { link: "api-queue", op: "write", rate: "rps" }, { link: "q-worker", op: "write", rate: "rps", speed: 0.7 }],
          util: {},
          queueFill: { queue: 3 },
          tags: { worker: "runs it later" },
          phoneFocus: ["api", "queue", "worker"],
        },
      ],
      chips: [{ id: "tools", label: "Tools behind one API: database, cache, index, queue", metric: "tools", format: "int" }],
      camera: { focus: ["client", "api", "db", "cache", "index", "queue", "worker"], phoneFocus: ["api", "db", "cache"] },
      body: [
        "You add a database, a cache for quick reads, a search index, and a message queue that holds slow jobs for a background worker.",
        "A read checks the cache first and asks the database only on a cache miss, when the data isn't there.",
        "A write lands in the database, then your own code updates the cache and the index.",
        "Your API now makes promises none of these tools makes alone, so how will you judge them?",
      ],
      callout: { kind: "key", text: "Combine tools behind an API and you have designed a new data system." },
      changed: [{ sign: "+", text: "Four boxes around the API, with a view for each path" }],
    },
    {
      id: "lenses",
      lesson: "1.2",
      name: "Three questions",
      title: "Three questions about the system you just built",
      tag: "insight",
      show: ["client", "api", "db", "cache", "index", "queue"],
      links: {},
      flows: [],
      util: {},
      chips: [{ id: "lenses", label: "Questions the book keeps asking", metric: "lenses", format: "int" }],
      camera: { focus: ["client", "api", "db", "cache", "index", "queue"], phoneFocus: ["api", "db", "cache"] },
      body: [
        "Reliability view: does your app keep working when the cache breaks?",
        "Scalability view: does it cope when traffic doubles?",
        "Maintainability view: can your team still add parts years from now?",
        "Reliability comes first, because something is about to break.",
      ],
      callout: { kind: "key", text: "These three questions apply to every data system you will build." },
      changed: [{ sign: "+", text: "Three views, one per question" }],
      panes: [
        {
          label: "Reliability",
          show: ["client", "api", "db", "cache"],
          down: ["cache"],
          links: { "c-api": "active", "api-db": "active", "api-cache": "cut" },
          flows: [{ link: "c-api", op: "read", rate: "rps" }, { link: "api-db", op: "read", rate: "rps" }, { link: "api-cache", op: "fail", rate: "rps" }],
          util: {},
          flags: [{ at: "cache", text: "A part fails; the service carries on", level: "warn" }],
        },
        {
          label: "Scalability",
          show: ["client", "api", "db"],
          links: { "c-api": "active", "api-db": "active" },
          flows: [{ link: "c-api", op: "read", rate: "rps" }, { link: "api-db", op: "read", rate: "rps" }],
          util: { api: "util.doubled", db: "util.doubled" },
          flags: [],
          tags: { client: "traffic doubles (example)" },
        },
        {
          label: "Maintainability",
          show: ["client", "api", "db", "cache", "index"],
          highlight: ["index"],
          links: { "c-api": "active", "api-db": "active", "api-cache": "active", "api-index": "async" },
          flows: [{ link: "c-api", op: "read", rate: "rps" }, { link: "api-index", op: "read", rate: "rps" }],
          util: {},
          flags: [],
          tags: { index: "new box, added later" },
        },
      ],
    },
    {
      id: "page",
      lesson: "5.1",
      name: "On one page",
      title: "Your app, through three lenses",
      tag: "recap",
      show: ["client", "api", "db", "cache", "index", "queue"],
      links: { "c-api": "active", "api-db": "active", "api-cache": "active", "api-index": "active", "api-queue": "active" },
      flows: [
        { link: "c-api", op: "read", rate: "rps" },
        { link: "api-db", op: "read", rate: "rps" },
        { link: "api-cache", op: "read", rate: "rps" },
        { link: "api-index", op: "read", rate: "rps" },
        { link: "api-queue", op: "write", rate: "rps" },
      ],
      util: {},
      queueFill: { queue: 3 },
      // Each lens covers the whole system, so the lenses sit above it as chips, not on one box each.
      tags: {},
      chips: [
        { id: "reliability", label: "Reliability: kinds of fault", metric: "hardware.kinds", format: "int" },
        { id: "scalability", label: "Scalability: ideas (load, performance, coping)", metric: "load.parts", format: "int" },
        { id: "maintainability", label: "Maintainability: habits", metric: "care.parts", format: "int" },
      ],
      // Each lens is a stress test on the same app: break a part, grow the load, change what it stores.
      whatIf: {
        label: "Stress it",
        base: "Running",
        options: [
          {
            id: "fault", label: "Inject a fault", ref: SUMMARY,
            note: "Reliability: the cache dies. In our example it answered 80% of reads, so the database now takes five times the reads, and users are still served.",
            down: ["cache"],
            links: { "c-api": "active", "api-db": "warn", "api-cache": "cut", "api-index": "active", "api-queue": "active" },
            flows: [
              { link: "c-api", op: "read", rate: "rps" },
              { link: "api-db", op: "read", rate: "rps", speed: 1.6 },
              { link: "api-cache", op: "fail", rate: "rps" },
              { link: "api-index", op: "read", rate: "rps" },
              { link: "api-queue", op: "write", rate: "rps" },
            ],
            flags: [{ at: "cache", text: "Fault: down", level: "bad" }, { at: "db", text: "{lens.dbReads|times} the reads", level: "warn" }],
            chips: [
              { id: "served", label: "Users served", metric: "lens.served", format: "pct" },
              { id: "db", label: "Database reads (our example)", metric: "lens.dbReads", format: "times", level: "warn" },
            ],
          },
          {
            id: "load", label: "10× the load", ref: SUMMARY,
            note: "Scalability: ten times the traffic. Our example API, 14% busy today, would need 140% of itself, and work piles up in the queue.",
            links: { "c-api": "warn", "api-db": "active", "api-cache": "active", "api-index": "active", "api-queue": "warn" },
            flows: [
              { link: "c-api", op: "read", rate: "rps", speed: 1.8 },
              { link: "api-db", op: "read", rate: "rps" },
              { link: "api-cache", op: "read", rate: "rps" },
              { link: "api-index", op: "read", rate: "rps" },
              { link: "api-queue", op: "write", rate: "rps", speed: 1.8 },
            ],
            util: { api: "lens.apiUtil" },
            queueFill: { queue: 5 },
            flags: [{ at: "api", text: "{lens.apiUtil|pct} of capacity", level: "bad" }],
            chips: [
              { id: "load", label: "Load", metric: "lens.load", format: "times" },
              { id: "api", label: "API busy (our example)", metric: "lens.apiUtil", format: "pct", levelFrom: "lens.apiUtil" },
            ],
          },
          {
            id: "change", label: "Change a requirement", ref: SUMMARY,
            note: "Maintainability: profiles gain a new field. In our example the database, search index, cache and worker all have to learn it; the simpler each part, the cheaper that is.",
            show: ["client", "api", "db", "cache", "index", "queue", "worker"],
            highlight: ["db", "index", "cache", "worker"],
            links: { "c-api": "active", "api-db": "async", "api-cache": "async", "api-index": "async", "api-queue": "async", "q-worker": "async" },
            flows: [{ link: "api-db", op: "write", rate: "rps" }, { link: "api-index", op: "write", rate: "rps" }, { link: "api-cache", op: "write", rate: "rps" }, { link: "q-worker", op: "write", rate: "rps" }],
            tags: { db: "new column", index: "re-index", cache: "new key shape", worker: "new code" },
            chips: [{ id: "touched", label: "Parts that must change (our example)", metric: "lens.touched", format: "int", level: "warn" }],
          },
        ],
      },
      camera: { focus: ["client", "api", "db", "cache", "index", "queue"], phoneFocus: ["api", "db", "cache"] },
      body: [
        "Your app has met faults of hardware, software and people. Reliability is staying correct through them.",
        "It has grown, and scalability starts by putting load and performance into numbers.",
        "It will live for years, so maintainability keeps it easy to run, understand and change.",
        "Stress it each way: break a part, grow the load, change a requirement.",
      ],
      callout: { kind: "key", text: "Reliable through faults, scalable as load grows, maintainable as needs change." },
      changed: [{ sign: "~", text: "Three lenses over the whole system" }],
    },
  ],
};

export const datasystemsBlock: SceneBlock = {
  scene: datasystems,
  title: "Thinking about data systems",
  covers: ["1.1", "1.2", "5.1"],
  metrics: (): Metrics => datasystemsMetrics,
};
