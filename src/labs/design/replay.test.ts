import { describe, expect, it } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { designFrame, lagAt } from "./replay";
import { runForReal } from "./run";

const g = DesignGraph.parse({
  version: 1,
  nodes: [
    { id: "c", type: "client", profile: "browser" },
    { id: "app", type: "app_server", profile: "generic", params: { instances: 2 } },
    { id: "cache", type: "cache", profile: "generic", params: { capacityKeys: 500 } },
    { id: "db", type: "database", profile: "generic" },
    { id: "q", type: "queue", profile: "generic", params: { consumers: 1 } },
    { id: "w", type: "database", profile: "generic", params: { serviceMs: 20 } },
  ],
  edges: [
    { id: "e1", from: "c", to: "app" },
    { id: "e2", from: "app", to: "cache" },
    { id: "e3", from: "app", to: "db", order: 1, missOf: "e2" },
    { id: "e4", from: "app", to: "q", ops: ["put"], async: true },
    { id: "e5", from: "q", to: "w" },
  ],
});
const tc = TestCase.parse({ id: "t", label: "t", seed: 1, load: { rps: 400, durationS: 10, operations: [{ name: "get", share: 0.8, kind: "read" }, { name: "put", share: 0.2, kind: "write" }] } });

describe("designFrame", () => {
  const run = runForReal(g, tc, 1, { requests: 20_000 });

  it("rides dots on every used edge at its measured rate, and lights the cache's hits as replies", () => {
    const v = designFrame(g, run, 0.5);
    expect(v.flows.find((f) => f.link === "e1")!.perSecond).toBeCloseTo(400, 0);
    const replies = v.flows.find((f) => f.link === "e2" && f.op === "reply")!;
    expect(replies.perSecond).toBeCloseTo(run.edges.e2 * run.nodes.find((n) => n.id === "cache")!.cache!.hitRate, 5);
    expect(v.tags.cache).toMatch(/% hits$/);
  });

  it("fills the queue with its real backlog and a store's capacity bar with its arrivals", () => {
    const q = run.nodes.find((n) => n.id === "q")!;
    expect(q.queue!.growing).toBe(true);
    expect(lagAt(q, 1)).toBeGreaterThan(lagAt(q, 0.1));
    expect(designFrame(g, run, 1).queueFill!.q).toBe(5);
    expect(designFrame(g, run, 1).util.db).toBeGreaterThan(0);
    expect(designFrame(g, run, 1).tags.db).toMatch(/\/s of /);
  });

  it("cuts a killed node's edges after the fault, not before", () => {
    const killed = runForReal(g, tc, 1, { requests: 20_000, fault: { kind: "kill", nodeId: "db" } });
    expect(designFrame(g, killed, 0.05).links.e3).toBe("active");
    const after = designFrame(g, killed, 0.5);
    expect(after.links.e3).toBe("cut");
    expect(after.down).toEqual(["db"]);
  });
});
