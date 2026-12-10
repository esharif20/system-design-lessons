// Scene "Scale up or out" (DDIA 1e, ch. 1, Approaches for Coping with Load; lesson.md 3.16-3.17).
// Steps hold names of metrics, never numbers. Busy levels and p99 come from the simulator (model.ts
// growthNumbers: the load diagram's database at 9,000 requests/s); the two systems in the last step
// are the book's example figures.
import { growthNumbers } from "@/src/explainer/model";
import type { Metrics, SceneBlock, SceneSpec } from "@/src/scene/types";

export function scalingMetrics(): Metrics {
  const none = growthNumbers("none"), up = growthNumbers("up"), out = growthNumbers("out");
  return {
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
    { id: "users", kind: "crowd", at: [-1.5, 6.5], label: "Users", priority: 2 },
    { id: "app", kind: "app_server", at: [3.2, 3.2], label: "App", instances: 4, priority: 3 },
    { id: "db", kind: "database", at: [9.8, 3.2], label: "Database", priority: 4 },
    { id: "dbup", kind: "database", at: [9.8, 2.5], label: "One bigger database", tone: "storage", scale: 1.38, priority: 4 },
    { id: "dbold", kind: "database", at: [9.8, -3], label: "Old machine", tone: "neutral", priority: 3 },
    { id: "router", kind: "load_balancer", variant: "router", at: [8.6, 2.8], label: "Router", scale: 0.85, priority: 3 },
    { id: "shard1", kind: "database", at: [8.62, -3.4], label: "Shard 1", tone: "storage", priority: 4 },
    { id: "shard2", kind: "database", at: [15.0, 2.65], label: "Shard 2", tone: "storage", priority: 4 },
    { id: "small", kind: "crowd", at: [-1.6, 2.9], label: "Small requests", priority: 3 },
    { id: "apilb", kind: "load_balancer", at: [4.2, 3.5], label: "Load balancer", scale: 0.9, priority: 3 },
    { id: "api1", kind: "app_server", at: [4.28, -2.6], label: "API 1", instances: 2, priority: 2 },
    { id: "api2", kind: "app_server", at: [10.4, 3.4], label: "API 2", instances: 2, priority: 2 },
    { id: "api3", kind: "app_server", at: [4.28, 9.6], label: "API 3", instances: 2, priority: 2 },
    { id: "uploader", kind: "client", at: [-1.5, 4.2], label: "Uploader", priority: 3 },
    { id: "blobq", kind: "queue", at: [2.8, 3.8], label: "Upload queue", priority: 3 },
    { id: "blobw", kind: "app_server", variant: "worker", scale: 0.85, at: [9.4, 3.5], label: "Upload worker", priority: 3 },
    { id: "blobs", kind: "database", at: [14.2, 3.5], label: "File store", priority: 3 },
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
      title: "The database has outgrown its machine",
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
        "Load has grown until the one database would need to be {none.util|pct} busy. Work piles up and p99 reaches {none.p99|ms}.",
        "There are two ways out: a more powerful machine, or more machines sharing the work.",
      ],
      callout: { kind: "watch", text: "Past 100% busy, the queue grows without limit." },
      changed: [{ sign: "~", text: "Load past what one database can serve" }],
    },
    {
      id: "upout",
      lesson: "3.16",
      name: "Up or out",
      title: "A bigger machine, or more of them",
      tag: "solution",
      show: ["users", "app", "dbup"],
      links: {}, flows: [], util: {},
      panes: [
        {
          label: "Scale up",
          show: ["users", "app", "dbup", "dbold"],
          links: { in: "active", dbup: "active" },
          flows: [{ link: "in", op: "read", rate: "rps" }, { link: "dbup", op: "read", rate: "rps" }],
          util: { dbup: "up.util" },
          tags: { dbup: "twice as fast", dbold: "unplugged" },
        },
        {
          label: "Scale out",
          show: ["users", "app", "router", "shard1", "shard2"],
          links: { in: "active", "to-router": "active", "r-s1": "active", "r-s2": "active" },
          flows: [
            { link: "in", op: "read", rate: "rps" },
            { link: "to-router", op: "read", rate: "rps" },
            { link: "r-s1", op: "read", rate: "rps", tint: "shardA" },
            { link: "r-s2", op: "read", rate: "rps", tint: "shardB" },
          ],
          util: { shard1: "out.util", shard2: "out.util" },
          linkTags: { "r-s1": "A–M", "r-s2": "N–Z" },
        },
      ],
      chips: [
        { id: "util", label: "Scaled up: busy", metric: "up.util", format: "pct", levelFrom: "up.util" },
        { id: "p99", label: "Scaled up: p99", metric: "up.p99", format: "ms" },
        { id: "out", label: "Scaled out: busy", metric: "out.util", format: "pct", levelFrom: "out.util" },
        { id: "outp99", label: "Scaled out: p99", metric: "out.p99", format: "ms" },
      ],
      camera: { focus: ["users", "app", "dbup"] },
      body: [
        "**Scaling up** swaps in a machine twice as fast: the database drops to {up.util|pct} busy and p99 to {up.p99|ms}.",
        "**Scaling out** splits the data across two shards that share nothing: each is {out.util|pct} busy, and p99 is {out.p99|ms}.",
        "Here both work. Out goes further, but a database split across machines is much harder to run than one big box. Most real systems mix the two.",
      ],
      callout: { kind: "good", text: "Scaling out can go further than one machine, but a database spread over machines is much harder to run." },
      changed: [{ sign: "+", text: "Scale up: one faster database" }, { sign: "+", text: "Scale out: two shards" }],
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
        "{a.rps} requests a second of {a.kb} kB each, or {b.perMinute} uploads a minute of {b.gb} GB each. Both move {a.mbps} MB a second.",
        "The first needs many servers answering quickly. The second needs a queue and somewhere to put very large files.",
        "So there is no general scalable architecture. Design around your own load parameters, and do not build for a load you may never have.",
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
  metrics: scalingMetrics,
};
