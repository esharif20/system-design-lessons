import { describe, expect, it } from "vitest";
import type { DesignGraph } from "@/src/contracts";
import { checkRunnable, friendlyWarnings } from "./runCheck";

const node = (id: string, type: string) => ({ id, type, profile: "x", params: {} });
const edge = (id: string, from: string, to: string) => ({ id, from, to, protocol: "http1_json", fanout: 1, order: 0, async: false });
const g = (nodes: ReturnType<typeof node>[], edges: ReturnType<typeof edge>[]) => ({ version: 1, nodes, edges }) as unknown as DesignGraph;
const labelOf = (id: string) => ({ c: "Client", load_balancer_1x7bja: "Load balancer", app: "App server" })[id] ?? id;

describe("checkRunnable", () => {
  it("refuses an empty graph", () => {
    const r = checkRunnable(g([], []), labelOf);
    expect(r.ok).toBe(false);
  });
  it("refuses a client with no outgoing arrow", () => {
    const r = checkRunnable(g([node("c", "client"), node("app", "app_server")], []), labelOf);
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.message).toContain("Draw an arrow from the Client");
  });
  it("refuses when arrows from the client lead only back to clients", () => {
    expect(checkRunnable(g([node("c", "client"), node("d", "client")], [edge("e1", "c", "d")]), labelOf).ok).toBe(false);
  });
  it("accepts a client that reaches a component, even through another", () => {
    expect(checkRunnable(g([node("c", "client"), node("app", "app_server")], [edge("e1", "c", "app")]), labelOf).ok).toBe(true);
  });
});

describe("friendlyWarnings", () => {
  const graph = g([node("c", "client"), node("load_balancer_1x7bja", "load_balancer"), node("app", "app_server")], [edge("el_9", "load_balancer_1x7bja", "app")]);
  it("swaps ids for labels, longest first, and edges for the arrow", () => {
    const out = friendlyWarnings(["load_balancer_1x7bja is saturated", "ignored edge el_9"], graph, labelOf);
    expect(out).toEqual(["Load balancer is saturated", "ignored edge the arrow from Load balancer to App server"]);
  });
});
