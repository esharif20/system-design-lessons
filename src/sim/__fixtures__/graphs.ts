// Test graphs and test cases shared by the simulator tests.
import { DesignGraph, TestCase } from "@/src/contracts";

type Params = Record<string, number>;

// client (browser) -> app_server (generic) over an inproc edge: the M/M/c test bench.
export const mmc = (concurrency: number, serviceMs: number, extra: Params = {}): DesignGraph =>
  DesignGraph.parse({
    version: 1,
    nodes: [
      { id: "client", type: "client", profile: "browser" },
      { id: "app", type: "app_server", profile: "generic", params: { instances: 1, concurrency, serviceMs, ...extra } },
    ],
    edges: [{ id: "e1", from: "client", to: "app", protocol: "inproc" }],
  });

export const load = (rps: number, durationS: number, warmupS: number, extra: Partial<TestCase> & { burst?: TestCase["load"]["burst"] } = {}): TestCase =>
  TestCase.parse({
    id: "tc",
    label: "test",
    seed: 1,
    ...extra,
    load: { rps, durationS, warmupS, operations: [{ name: "read", share: 1, kind: "read" }], ...(extra.burst ? { burst: extra.burst } : {}) },
  });

// The gate's numbers: 80/s, seed 1, 200k requests, 10% warm-up.
export const gateCase = () => load(80, 2500, 250);

// app -> cache (read-through: cache calls the database on a miss).
export const readThrough = (hitRate: number): DesignGraph =>
  DesignGraph.parse({
    version: 1,
    nodes: [
      { id: "client", type: "client", profile: "browser" },
      { id: "app", type: "app_server", profile: "generic", params: { concurrency: 64, serviceMs: 1 } },
      { id: "cache", type: "cache", profile: "generic", params: { hitRate, serviceMs: 0.5, instances: 1 } },
      { id: "db", type: "database", profile: "generic", params: { serviceMs: 5, concurrency: 16 } },
    ],
    edges: [
      { id: "e1", from: "client", to: "app", protocol: "inproc" },
      { id: "e2", from: "app", to: "cache", protocol: "inproc" },
      { id: "e3", from: "cache", to: "db", protocol: "inproc" },
    ],
  });

// Cache-aside: app asks the cache (order 0), then the database only on a miss (order 1, missOf).
export const cacheAside = (hitRate: number): DesignGraph =>
  DesignGraph.parse({
    version: 1,
    nodes: [
      { id: "client", type: "client", profile: "browser" },
      { id: "app", type: "app_server", profile: "generic", params: { concurrency: 64, serviceMs: 1 } },
      { id: "cache", type: "cache", profile: "generic", params: { hitRate, serviceMs: 0.5 } },
      { id: "db", type: "database", profile: "generic", params: { serviceMs: 5, concurrency: 16 } },
    ],
    edges: [
      { id: "e1", from: "client", to: "app", protocol: "inproc" },
      { id: "toCache", from: "app", to: "cache", protocol: "inproc", order: 0 },
      { id: "toDb", from: "app", to: "db", protocol: "inproc", order: 1, missOf: "toCache" },
    ],
  });

// app writes to a queue (reply after enqueue); one consumer calls a worker service.
export const withQueue = (consumers: number): DesignGraph =>
  DesignGraph.parse({
    version: 1,
    nodes: [
      { id: "client", type: "client", profile: "browser" },
      { id: "app", type: "app_server", profile: "generic", params: { concurrency: 8, serviceMs: 2 } },
      { id: "q", type: "queue", profile: "generic", params: { serviceMs: 0.5, consumers } },
      { id: "worker", type: "app_server", profile: "generic", params: { concurrency: 8, serviceMs: 20 } },
    ],
    edges: [
      { id: "e1", from: "client", to: "app", protocol: "inproc" },
      { id: "e2", from: "app", to: "q", protocol: "inproc" },
      { id: "e3", from: "q", to: "worker", protocol: "inproc" },
    ],
  });
