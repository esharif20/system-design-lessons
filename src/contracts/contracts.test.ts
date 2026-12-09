import { describe, expect, it } from "vitest";
import { DesignGraph, graphHash, resultKey } from "./index";

const g = {
  version: 1,
  nodes: [
    { id: "c", type: "client", profile: "browser" },
    { id: "app", type: "app_server", profile: "generic", params: { serviceMs: 10 } },
  ],
  edges: [{ id: "e1", from: "c", to: "app" }],
};

describe("contracts", () => {
  it("parses a minimal graph with defaults", () => {
    const p = DesignGraph.parse(g);
    expect(p.edges[0]).toMatchObject({ protocol: "http1_json", fanout: 1, order: 0, async: false });
  });
  it("rejects an unknown profile and a bad param", () => {
    expect(DesignGraph.safeParse({ ...g, nodes: [{ id: "x", type: "cache", profile: "postgres" }] }).success).toBe(false);
    expect(DesignGraph.safeParse({ ...g, nodes: [{ id: "x", type: "cache", profile: "redis", params: { shards: 2 } }] }).success).toBe(false);
  });
  it("hashes independent of order, labels and defaults", () => {
    const shuffled = { ...g, nodes: [...g.nodes].reverse().map((n) => ({ ...n, label: "x" })), edges: [{ ...g.edges[0], fanout: 1 }] };
    expect(graphHash(shuffled)).toBe(graphHash(g));
  });
  it("keys results by test case content", () => {
    expect(resultKey(g, { rps: 1 }, 1)).not.toBe(resultKey(g, { rps: 10 }, 1));
  });
});
