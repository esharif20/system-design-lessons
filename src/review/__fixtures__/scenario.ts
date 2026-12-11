// A small made-up scenario for tests. Its rubric carries the marker RUBRIC-SECRET, and its bands use
// numbers found nowhere else, so tests can check nothing hidden leaks into prompts or responses.
import { ScenarioHidden, ScenarioPublic, type DesignGraph } from "@/src/contracts";
import { ApiFailure } from "@/src/auth/errors";
import type { ContentSource } from "../deps";

export const graph: DesignGraph = {
  version: 1,
  nodes: [
    { id: "web", type: "client", profile: "browser", params: {} },
    { id: "app", type: "app_server", profile: "generic", params: { instances: 2, serviceMs: 10 } },
  ],
  edges: [{ id: "e1", from: "web", to: "app", protocol: "inproc", fanout: 1, order: 0, async: false }],
};

export const scenarioPublic = ScenarioPublic.parse({
  id: "test-book.1.counter",
  book: "test-book",
  chapter: 1,
  kind: "classic",
  title: "A page-view counter",
  timeLimitMin: 20,
  briefMd: "Count page views for a small site.",
  palette: ["client", "app_server", "database"],
  estimates: [
    { id: "peak_rps", label: "Peak requests per second", unit: "req/s" },
    { id: "storage_gb", label: "Storage after a year", unit: "GB" },
  ],
  testCases: [
    {
      id: "base",
      label: "Normal day",
      load: { rps: 100, durationS: 60, operations: [{ name: "view", share: 1, kind: "write" }] },
      invariants: [
        { id: "fast", kind: "p99_below", ms: 200 },
        { id: "no-errors", kind: "error_rate_below", max: 0.01 },
      ],
      seed: 1,
    },
  ],
  referenceSolutions: [{ id: "one", rank: 1, title: "One server", graph, whyMd: "Simple." }],
  concepts: [],
});

export const scenarioHidden = ScenarioHidden.parse({
  id: "test-book.1.counter",
  facts: [
    { id: "traffic", topic: "how much traffic", answer: "About 1,000 views a second at peak.", matters: true, tag: "scale", assume: "Assume about 1,000 views a second at peak." },
    { id: "retention", topic: "how long to keep data", answer: "Keep daily totals for a year.", matters: true, tag: "constraint", assume: "Assume daily totals are kept for a year." },
    { id: "colour", topic: "visual identity", answer: "The brand colour is teal.", matters: false, tag: "functional" },
  ],
  estimateBands: [
    { id: "peak_rps", low: 811, high: 1_237 },
    { id: "storage_gb", low: 3.17, high: 7.43 },
  ],
  rubric: [
    { id: "bottleneck", check: "RUBRIC-SECRET names the bottleneck", guide: "RUBRIC-SECRET guide: says the single app server saturates first" },
    { id: "tradeoff", check: "RUBRIC-SECRET weighs a trade-off", guide: "RUBRIC-SECRET guide: batching writes trades freshness for throughput" },
  ],
  followUps: [
    { id: "busy", trigger: { kind: "utilisation", above: 0.01 }, question: "Your {node} reached {util}% in “{case}”. What next?", good: "GOOD-SECRET: add capacity", level: "mid" },
    { id: "queue", trigger: { kind: "has_node", nodeType: "queue" }, question: "Why a queue?", good: "GOOD-SECRET: lag", level: "senior" },
    { id: "why", trigger: { kind: "always" }, question: "What would you change at ten times the load?", good: "GOOD-SECRET: shard", level: "senior" },
  ],
});

export const content: ContentSource = {
  scenario: (id) => {
    if (id !== scenarioPublic.id) throw new ApiFailure("not_found", `No scenario ${id}.`);
    return scenarioPublic;
  },
  hidden: (id) => {
    if (id !== scenarioHidden.id) throw new ApiFailure("not_found", `No scenario ${id}.`);
    return scenarioHidden;
  },
};
