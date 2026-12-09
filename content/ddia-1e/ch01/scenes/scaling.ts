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
    { id: "users", kind: "crowd", at: [-1, 7], label: "Users", priority: 2 },
    { id: "app", kind: "app_server", at: [4, 3], label: "App", instances: 4, priority: 3 },
    { id: "db", kind: "database", at: [10, 3], label: "Database", priority: 4 },
    { id: "dbup", kind: "database", at: [10, 3], label: "One bigger database", tone: "storage", priority: 4 },
    { id: "dbout", kind: "database", at: [10, 3], label: "Two shards", shards: 2, priority: 4 },
    { id: "small", kind: "crowd", at: [-1, 7], label: "Small requests", priority: 3 },
    { id: "apis", kind: "app_server", at: [4, 3], label: "API servers", instances: 16, priority: 3 },
    { id: "uploader", kind: "client", at: [-1, 7], label: "Uploader", priority: 3 },
    { id: "blobq", kind: "queue", at: [4, 3], label: "Upload queue", priority: 3 },
    { id: "blobs", kind: "database", at: [11.5, 3], label: "File store", priority: 3 },
  ],
  links: [
    { id: "in", from: "users", to: "app", ops: ["read"] },
    { id: "db", from: "app", to: "db", ops: ["read"] },
    { id: "dbup", from: "app", to: "dbup", ops: ["read"] },
    { id: "dbout", from: "app", to: "dbout", ops: ["read"] },
    { id: "a-in", from: "small", to: "apis", ops: ["read"] },
    { id: "b-in", from: "uploader", to: "blobq", ops: ["write"] },
    { id: "b-out", from: "blobq", to: "blobs", ops: ["write"] },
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
          show: ["users", "app", "dbup"],
          links: { in: "active", dbup: "active" },
          flows: [{ link: "in", op: "read", rate: "rps" }, { link: "dbup", op: "read", rate: "rps" }],
          util: { dbup: "up.util" },
          tags: { dbup: "twice as fast" },
        },
        {
          label: "Scale out",
          show: ["users", "app", "dbout"],
          links: { in: "active", dbout: "active" },
          flows: [{ link: "in", op: "read", rate: "rps" }, { link: "dbout", op: "read", rate: "rps" }],
          util: { dbout: "out.util" },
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
      show: ["small", "apis"],
      links: {}, flows: [], util: {},
      panes: [
        {
          label: "Many small requests",
          show: ["small", "apis"],
          links: { "a-in": "active" },
          flows: [{ link: "a-in", op: "read", rate: "a.rps" }],
          util: {},
          tags: { small: "{a.rps}/s × {a.kb} kB" },
        },
        {
          label: "A few huge uploads",
          show: ["uploader", "blobq", "blobs"],
          links: { "b-in": "active", "b-out": "async" },
          flows: [{ link: "b-in", op: "write", rate: "b.perMinute" }],
          util: {},
          tags: { uploader: "{b.perMinute}/min × {b.gb} GB" },
        },
      ],
      chips: [
        { id: "a", label: "Small requests: MB/s", metric: "a.mbps", format: "int" },
        { id: "b", label: "Huge uploads: MB/s", metric: "b.mbps", format: "int" },
      ],
      camera: { focus: ["small", "apis"] },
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
