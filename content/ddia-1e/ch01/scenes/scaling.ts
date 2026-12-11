// Scene "Scale up or out" (DDIA 1e, ch. 1, Approaches for Coping with Load; lesson.md 3.16-3.17).
// Steps hold names of metrics, never numbers. Busy levels and p99 come from the simulator (model.ts
// growthNumbers: the load diagram's database at 9,000 requests/s); the two systems in the last step
// are the book's example figures.
import { growthNumbers } from "@/src/explainer/model";
import type { Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";

const COPE = { book: "ddia-1e", chapter: 1, section: "Approaches for Coping with Load" };

// The up-or-out step's slider multiplies the load. Its arithmetic is ours, starting from the
// simulator's busy level for one database at today's load: scaling up buys a machine just fast enough,
// up to our example ceiling of 4× the original; scaling out adds identical shards until each is under
// 70% busy. A query that must ask every shard (cross-shard) costs each shard the whole load again.
export const MAX_UP = 4;
const TARGET = 0.7;
export function upOutMetrics(mult: number, base = growthNumbers("none").util): Metrics {
  const need = base * mult; // in original machines' worth of work
  const speed = Math.min(MAX_UP, Math.max(1, 2 ** Math.ceil(Math.log2(need / TARGET))));
  const n = Math.max(1, Math.ceil(need / TARGET));
  return {
    "uo.mult": mult,
    "uo.limit": MAX_UP / base, // the load at which the biggest machine is 100% busy
    "uo.speed": speed, "uo.util": need / speed, "uo.capped": need / speed >= 1 ? 1 : 0,
    "uo.n": n, "uo.outUtil": need / n,
    "uo.crossUtil": need, // every query visits every shard: each carries the full load
    "uo.rps": 9000 * mult,
  };
}

export function scalingMetrics(mult = 1): Metrics {
  const none = growthNumbers("none"), up = growthNumbers("up"), out = growthNumbers("out");
  return {
    ...upOutMetrics(mult, none.util),
    rps: 9000, // the load the model applies; packets only
    "none.util": none.util, "none.p99": none.p99Ms, "none.over": none.util >= 1 ? 1 : 0,
    "up.util": up.util, "up.p99": up.p99Ms,
    "out.util": out.util, "out.p99": out.p99Ms,
    // The book's two systems with the same throughput (DDIA 1e, ch. 1, Approaches for Coping with Load).
    "a.rps": 100_000, "a.kb": 1, "a.mbps": (100_000 * 1) / 1000,
    "b.perMinute": 3, "b.gb": 2, "b.mbps": (3 * 2 * 1000) / 60,
  };
}

export const scaling: SceneSpec = {
  id: "scaling",
  title: "Scale up or out",
  entities: [
    { id: "users", kind: "crowd", at: [-1.5, 6.5], label: "Users", priority: 2,
      explain: { line: "Everyone sending requests to the service", why: ["Their requests are the load, meaning the work to be handled.", "As that load grows, the system behind must find more room."], ref: COPE } },
    { id: "app", kind: "app_server", at: [3.2, 3.2], label: "App", instances: 4, priority: 3,
      explain: { line: "The servers running the program’s logic", why: ["They take users’ requests and fetch data from the database.", "Several copies can share this work easily."], ref: COPE } },
    { id: "db", kind: "database", at: [9.8, 3.2], label: "Database", priority: 4,
      explain: { line: "The single database holding all the data", why: ["Every request ends up reading from it.", "One machine can only do so much, so it becomes the limit."], ours: true } },
    { id: "dbup", kind: "database", at: [9.8, 2.5], label: "One bigger database", tone: "storage", scale: 1.38, priority: 4,
      explain: { line: "The same database moved to a more powerful machine", why: ["This is scaling up: buying a stronger single computer.", "It is simple to run, but machines only get so big."], ref: COPE } },
    { id: "dbold", kind: "database", at: [7.5, -4], label: "Old machine", tone: "neutral", priority: 3,
      explain: { line: "The smaller machine that has been replaced", why: ["It held the database before the upgrade.", "Scaling up means moving off it onto something stronger."], ref: COPE } },
    { id: "router", kind: "load_balancer", variant: "router", at: [8.6, 2.8], label: "Router", scale: 0.85, priority: 3,
      explain: { line: "A signpost sending each request to the right shard", why: ["It looks at which data a request needs.", "It then forwards the request to the machine holding that data."], ours: true } },
    { id: "shard1", kind: "database", at: [8.62, -3.4], label: "Shard 1", tone: "storage", priority: 4,
      explain: { line: "A database holding one slice of the data", why: ["A shard is one part of data split across machines.", "It handles only requests for its own slice, sharing the load."], ours: true } },
    { id: "shard2", kind: "database", at: [15.0, 2.65], label: "Shard 2", tone: "storage", priority: 4,
      explain: { line: "A database holding the other slice of data", why: ["It has its own machine and shares nothing with the first.", "Splitting this way is scaling out: adding machines rather than power."], ref: COPE } },
    { id: "small", kind: "crowd", at: [-1.6, 2.9], label: "Small requests", priority: 3,
      explain: { line: "A very large number of tiny requests", why: ["Each one carries little data, but they arrive constantly.", "They stress how many requests the system can answer."], ref: COPE } },
    { id: "apilb", kind: "load_balancer", at: [4.2, 3.5], label: "Load balancer", scale: 0.9, priority: 3,
      explain: { line: "A traffic director spreading requests across servers", why: ["It passes each request to one of the API servers.", "No single server then has to take everything."], ref: COPE } },
    { id: "api1", kind: "app_server", at: [4.28, -2.6], label: "API 1", instances: 2, priority: 2,
      explain: { line: "A group of servers answering small requests", why: ["API servers run the code that handles each request.", "Any of them can serve any request, so adding more helps."], ref: COPE } },
    { id: "api2", kind: "app_server", at: [10.4, 3.4], label: "API 2", instances: 2, priority: 2,
      explain: { line: "Another group of identical API servers", why: ["It takes its share of requests from the load balancer.", "Copies like this add room for more traffic."], ref: COPE } },
    { id: "api3", kind: "app_server", at: [4.28, 9.6], label: "API 3", instances: 2, priority: 2,
      explain: { line: "A third group sharing the same work", why: ["It does exactly what the other API groups do.", "More groups mean each one carries less of the load."], ours: true } },
    { id: "uploader", kind: "client", at: [-1.5, 4.2], label: "Uploader", priority: 3,
      explain: { line: "A user sending very large files", why: ["Uploads are rare compared with small requests, but each is huge.", "They stress how much data the system can move and store."], ref: COPE } },
    { id: "blobq", kind: "queue", at: [2.8, 3.8], label: "Upload queue", priority: 3,
      explain: { line: "A waiting line for uploaded files", why: ["It holds each upload until a worker is free.", "This stops slow, large files from blocking the sender."], ours: true } },
    { id: "blobw", kind: "app_server", variant: "worker", scale: 0.85, at: [9.4, 3.5], label: "Upload worker", priority: 3,
      explain: { line: "A background program that processes each upload", why: ["It takes files from the queue one at a time.", "It then writes them to the file store."], ours: true } },
    { id: "blobs", kind: "database", at: [14.2, 3.5], label: "File store", priority: 3,
      explain: { line: "Storage built to keep very large files", why: ["It receives finished uploads from the worker.", "Big files need a different kind of home from small records."], ours: true } },
  ],
  links: [
    { id: "in", from: "users", to: "app", ops: ["read"] },
    { id: "db", from: "app", to: "db", ops: ["read"] },
    { id: "dbup", from: "app", to: "dbup", ops: ["read"] },
    { id: "to-router", from: "app", to: "router", ops: ["read"] },
    { id: "r-s1", from: "router", to: "shard1", ops: ["read"] },
    { id: "r-s2", from: "router", to: "shard2", ops: ["read"] },
    { id: "a-lb", from: "small", to: "apilb", ops: ["read"] },
    { id: "lb-a1", from: "apilb", to: "api1", ops: ["read"] },
    { id: "lb-a2", from: "apilb", to: "api2", ops: ["read"] },
    { id: "lb-a3", from: "apilb", to: "api3", ops: ["read"] },
    { id: "b-in", from: "uploader", to: "blobq", ops: ["write"] },
    { id: "b-pull", from: "blobq", to: "blobw", ops: ["write"] },
    { id: "b-out", from: "blobw", to: "blobs", ops: ["write"] },
  ],
  legend: ["read", "write"],
  steps: [
    {
      id: "overload",
      lesson: "3.16",
      name: "Outgrown",
      title: "Your database outgrows its machine",
      tag: "problem",
      show: ["users", "app", "db"],
      links: { in: "active", db: "active" },
      flows: [{ link: "in", op: "read", rate: "rps" }, { link: "db", op: "read", rate: "rps" }],
      util: { db: "none.util" },
      stacks: { db: "none.util" },
      flags: [{ at: "db", text: "Over capacity", level: "bad", when: "none.over" }],
      chips: [
        { id: "util", label: "Database busy", metric: "none.util", format: "pct", levelFrom: "none.util" },
        { id: "p99", label: "p99 response time", metric: "none.p99", format: "ms", levelFrom: "none.util" },
      ],
      camera: { focus: ["users", "app", "db"] },
      body: [
        "In this model load has grown until the one database would need to be {none.util|pct} busy, and p99 reaches {none.p99|ms}.",
        "There are two ways out: a more powerful machine, or more machines sharing the work. Try each below the stage.",
      ],
      callout: { kind: "watch", text: "Past 100% busy, the queue grows without limit." },
      whatIf: {
        label: "Fix",
        base: "One database",
        options: [
          {
            id: "up", label: "Scale up", ref: COPE,
            note: "Scaling up means moving to a more powerful machine. In our simulator it is twice as fast: the database drops to {up.util|pct} busy and p99 to {up.p99|ms}.",
            show: ["users", "app", "dbup", "dbold"],
            links: { in: "active", dbup: "active" },
            flows: [{ link: "in", op: "read", rate: "rps" }, { link: "dbup", op: "read", rate: "rps" }],
            util: { dbup: "up.util" },
            stacks: {},
            flags: [],
            tags: { dbup: "twice as fast", dbold: "unplugged" },
            chips: [
              { id: "util", label: "Database busy", metric: "up.util", format: "pct", levelFrom: "up.util" },
              { id: "p99", label: "p99 response time", metric: "up.p99", format: "ms", levelFrom: "up.util" },
            ],
          },
          {
            id: "out", label: "Scale out", ours: true,
            note: "Split the data over two machines that share nothing: each is {out.util|pct} busy and p99 is {out.p99|ms} (our simulator). The router and key ranges are our illustration.",
            show: ["users", "app", "router", "shard1", "shard2"],
            links: { in: "active", "to-router": "active", "r-s1": "active", "r-s2": "active" },
            flows: [
              { link: "in", op: "read", rate: "rps" },
              { link: "to-router", op: "read", rate: "rps" },
              { link: "r-s1", op: "read", rate: "rps", tint: "shardA" },
              { link: "r-s2", op: "read", rate: "rps", tint: "shardB" },
            ],
            util: { shard1: "out.util", shard2: "out.util" },
            stacks: {},
            flags: [],
            linkTags: { "r-s1": "A–M", "r-s2": "N–Z" },
            chips: [
              { id: "util", label: "Each shard busy", metric: "out.util", format: "pct", levelFrom: "out.util" },
              { id: "p99", label: "p99 response time", metric: "out.p99", format: "ms", levelFrom: "out.util" },
            ],
          },
        ],
      },
      changed: [{ sign: "~", text: "Load past what one database can serve" }],
    },
    {
      id: "upout",
      lesson: "3.16",
      name: "Up or out",
      title: "A bigger machine, or more of them",
      tag: "solution",
      // Base: scale up. The bigger machine grows with the load until it hits our ceiling.
      show: ["users", "app", "dbup", "dbold"],
      links: { in: "active", dbup: "active" },
      flows: [{ link: "in", op: "read", rate: "uo.rps" }, { link: "dbup", op: "read", rate: "uo.rps" }],
      util: { dbup: "uo.util" },
      tags: { dbup: "{uo.speed|times} the old machine", dbold: "unplugged" },
      flags: [{ at: "dbup", text: "No bigger machine to buy", level: "bad", when: "uo.capped" }],
      chips: [
        { id: "load", label: "Load", metric: "uo.mult", format: "times" },
        { id: "size", label: "Machine speed (our ceiling: 4×)", metric: "uo.speed", format: "times" },
        { id: "busy", label: "Busy", metric: "uo.util", format: "pct", levelFrom: "uo.util" },
      ],
      control: { id: "mult", label: "Load, times today's", min: 1, max: 20, scale: "linear", input: "mult", unit: "times" },
      whatIf: {
        label: "Grow by",
        base: "Scaling up",
        options: [
          {
            id: "out", label: "Scaling out", ref: COPE,
            note: "Each shard holds a slice of the data and shares nothing. Our example adds shards until each is under 70% busy: {uo.n} at this load.",
            show: ["users", "app", "router", "shard1", "shard2"],
            links: { in: "active", "to-router": "active", "r-s1": "active", "r-s2": "active" },
            flows: [
              { link: "in", op: "read", rate: "uo.rps" },
              { link: "to-router", op: "read", rate: "uo.rps" },
              { link: "r-s1", op: "read", rate: "uo.rps", tint: "shardA" },
              { link: "r-s2", op: "read", rate: "uo.rps", tint: "shardB" },
            ],
            util: { shard1: "uo.outUtil", shard2: "uo.outUtil" },
            tags: { router: "{uo.n} shards in all" },
            flags: [],
            linkTags: { "r-s1": "keys A–M", "r-s2": "keys N–Z" },
            chips: [
              { id: "load", label: "Load", metric: "uo.mult", format: "times" },
              { id: "size", label: "Shards (our example)", metric: "uo.n", format: "int" },
              { id: "busy", label: "Each shard busy", metric: "uo.outUtil", format: "pct", levelFrom: "uo.outUtil" },
            ],
          },
          {
            id: "cross", label: "Out, with cross-shard queries", ours: true,
            note: "Now every query needs data from every shard, so the router asks them all and waits for each. Each shard does the whole load's work again: sharding bought nothing.",
            show: ["users", "app", "router", "shard1", "shard2"],
            links: { in: "active", "to-router": "active", "r-s1": "warn", "r-s2": "warn" },
            flows: [
              { link: "in", op: "read", rate: "uo.rps" },
              { link: "to-router", op: "read", rate: "uo.rps" },
              { link: "r-s1", op: "fanout", rate: "uo.rps" },
              { link: "r-s2", op: "fanout", rate: "uo.rps" },
            ],
            util: { shard1: "uo.crossUtil", shard2: "uo.crossUtil" },
            tags: { router: "asks all {uo.n} shards" },
            flags: [{ at: "router", text: "Every query visits every shard", level: "warn" }],
            chips: [
              { id: "load", label: "Load", metric: "uo.mult", format: "times" },
              { id: "size", label: "Shards (our example)", metric: "uo.n", format: "int" },
              { id: "busy", label: "Each shard busy", metric: "uo.crossUtil", format: "pct", levelFrom: "uo.crossUtil" },
            ],
          },
        ],
      },
      camera: { focus: ["users", "app", "dbup", "dbold"] },
      body: [
        "**Scaling up** moves to a more powerful machine; **scaling out** spreads the data across several.",
        "In this model, past {uo.limit|times} today's load even our biggest machine (4×) is overloaded: drag the load and watch.",
        "Machines that share nothing form a **shared-nothing architecture**; shards go further, but queries that need every shard lose the gain.",
        "So is there a design that simply scales?",
      ],
      callout: { kind: "good", text: "Scaling up is simpler, scaling out goes further, and most designs blend them." },
      changed: [{ sign: "+", text: "A load slider: one machine hits a ceiling, shards keep going until queries cross them" }],
    },
    {
      id: "nosauce",
      lesson: "3.17",
      name: "No magic sauce",
      title: "Same throughput, nothing alike",
      tag: "insight",
      show: ["small", "apilb", "api1", "api2", "api3"],
      links: {}, flows: [], util: {},
      panes: [
        {
          label: "Many small requests",
          show: ["small", "apilb", "api1", "api2", "api3"],
          links: { "a-lb": "active", "lb-a1": "active", "lb-a2": "active", "lb-a3": "active" },
          flows: [
            { link: "a-lb", op: "read", rate: "a.rps" },
            { link: "lb-a1", op: "read", rate: "a.rps" },
            { link: "lb-a2", op: "read", rate: "a.rps" },
            { link: "lb-a3", op: "read", rate: "a.rps" },
          ],
          util: {},
          tags: { small: "{a.rps}/s × {a.kb} kB", apilb: "spreads over 16 servers" },
        },
        {
          label: "A few huge uploads",
          show: ["uploader", "blobq", "blobw", "blobs"],
          links: { "b-in": "active", "b-pull": "active", "b-out": "active" },
          flows: [
            { link: "b-in", op: "write", rate: "b.perMinute", speed: 0.7 },
            { link: "b-pull", op: "write", rate: "b.perMinute", speed: 0.55 },
            { link: "b-out", op: "write", rate: "b.perMinute", speed: 0.55 },
          ],
          util: {},
          queueFill: { blobq: 3 },
          tags: { uploader: "{b.perMinute}/min × {b.gb} GB", blobq: "3 queued" },
        },
      ],
      chips: [
        { id: "a", label: "Small requests: MB/s", metric: "a.mbps", format: "int" },
        { id: "b", label: "Huge uploads: MB/s", metric: "b.mbps", format: "int" },
      ],
      camera: { focus: ["small", "apilb", "api1", "api2", "api3"] },
      body: [
        "{a.rps} requests a second at {a.kb} kB each, or {b.perMinute} uploads a minute at {b.gb} GB each: both move about {a.mbps} MB a second.",
        "The small requests need many servers answering quickly; the huge uploads need a queue and room for very large files.",
        "So no architecture scales in general; yours should rest on what is common and rare in your load.",
        "Making it scale is half the story; the other half is living with it for years.",
      ],
      callout: { kind: "key", text: "Scale for the load you have, described by your own load parameters." },
      changed: [{ sign: "+", text: "Two systems with the same throughput" }],
    },
  ],
};

export const scalingBlock: SceneBlock = {
  scene: scaling,
  title: "Scale up or out",
  covers: ["3.16", "3.17"],
  metrics: (mult: number) => scalingMetrics(mult),
};
