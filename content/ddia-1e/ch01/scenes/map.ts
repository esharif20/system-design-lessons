// Chapter 1 at a glance (GH-53), for the book page card. The chapter's running example, one
// timeline service, with each block named for the idea the chapter hangs on it: the three concerns,
// and under scalability the load parameters, percentiles and fan-out. Our wording, not the book's.
import type { ChapterMapSpec } from "@/src/scene/types";

const LOAD = { book: "ddia-1e", chapter: 1, section: "Describing Load" };
const SCALE = { book: "ddia-1e", chapter: 1, section: "Scalability" };
const REL = { book: "ddia-1e", chapter: 1, section: "Reliability" };
const MAINT = { book: "ddia-1e", chapter: 1, section: "Maintainability" };

export const ch01Map: ChapterMapSpec = {
  chapter: 1,
  caption: "One service, three concerns: where reliability, scalability and maintainability show up",
  // Packet rates only: they set how busy the loop looks and are never shown.
  metrics: { reads: 900, posts: 60, fanout: 8 },
  scene: {
    id: "ch01-map",
    title: "Chapter 1 at a glance",
    entities: [
      { id: "load", kind: "crowd", at: [-1.2, 6.4], label: "Load parameters", priority: 4,
        explain: { line: "The numbers describing how busy a service is", why: ["Examples are how often people read and how often they post.", "You need them before you can ask whether the system will cope."], ref: LOAD } },
      { id: "api", kind: "app_server", instances: 3, at: [3.6, 2.4], label: "Scalability", priority: 5,
        explain: { line: "Servers that must cope as the load grows", why: ["Scalability means handling more work without falling over.", "Percentiles, such as p99, show how slow the slowest replies are."], ref: SCALE } },
      { id: "cache", kind: "cache", variant: "timelines", at: [12, 3], label: "Fan-out on write", priority: 4,
        explain: { line: "Timelines filled in advance when someone posts", why: ["Fan-out means one post causing many writes, one per follower.", "This does extra work at posting time so that reading is quick."], ref: LOAD } },
      { id: "store", kind: "database", shards: 4, faultedShard: 2, at: [3, -4.6], label: "Reliability", priority: 5,
        explain: { line: "A split database that must survive broken parts", why: ["The data is divided into shards, meaning slices on separate machines.", "Reliability asks what happens when one of them goes wrong."], ref: REL } },
      { id: "ops", kind: "app_server", variant: "monitor", at: [-3.4, -0.4], label: "Maintainability", priority: 5,
        explain: { line: "Watching and changing the system over many years", why: ["Maintainability means people can keep it running and improve it.", "Clear monitoring and simple design make that work easier."], ref: MAINT } },
    ],
    links: [
      { id: "read", from: "load", to: "api", ops: ["read"] },
      { id: "fan", from: "api", to: "cache", ops: ["fanout"], bend: "direct" },
      { id: "write", from: "api", to: "store", ops: ["write"] },
      { id: "watch", from: "ops", to: "api", ops: ["read"] },
    ],
    legend: ["read", "write", "fanout"],
    steps: [
      {
        id: "map",
        name: "At a glance",
        title: "Chapter 1 at a glance",
        tag: "recap",
        show: ["load", "api", "cache", "store", "ops"],
        links: { read: "active", fan: "active", write: "active", watch: "idle" },
        flows: [
          { link: "read", op: "read", rate: "reads" },
          { link: "fan", op: "fanout", rate: "posts", fanout: "fanout" },
          { link: "write", op: "write", rate: "posts" },
        ],
        util: {},
        tags: { load: "reads/s, posts/s", api: "p50, p99 latency", cache: "vs fan-out on read", store: "survives a fault", ops: "simple, evolvable" },
        chips: [],
        camera: { focus: ["load", "api", "cache", "store", "ops"] },
        body: [],
        callout: { kind: "key", text: "" },
        changed: [],
      },
    ],
  },
};
