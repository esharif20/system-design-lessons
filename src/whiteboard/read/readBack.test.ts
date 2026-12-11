import { describe, expect, it } from "vitest";
import { DesignGraph } from "@/src/contracts";
import { canvasToGraph } from "../toGraph";
import type { CanvasElement } from "../types";
import { cardText, pathPreview, readBack } from "./readBack";
import { suggest } from "./suggest";

const comp = (id: string, type: string, profile = "generic", params: Record<string, number> = {}) => ({ id, type: "rectangle", customData: { sdm: { id, type, profile, params } } });
const arrow = (id: string, from: string | null, to: string | null, sdm: object = {}) => ({ id, type: "arrow", startBinding: from ? { elementId: from } : null, endBinding: to ? { elementId: to } : null, customData: { sdm: { id, ...sdm } } });
const ops = [{ name: "get", kind: "read" as const }, { name: "put", kind: "write" as const }];

const els = [
  comp("c", "client", "browser"), comp("app", "app_server", "generic", { instances: 3 }), comp("cache", "cache", "redis"), comp("db", "database"), comp("q", "queue"),
  arrow("e1", "c", "app"), arrow("e2", "app", "cache"), arrow("e3", "app", "db"), arrow("e4", "app", "q", { ops: ["put"], async: true }),
  { id: "junk", type: "rectangle" }, arrow("loose", "app", null),
] as CanvasElement[];

describe("readBack", () => {
  const g = canvasToGraph(els).graph;
  const marks = readBack(els, g, ops);
  const mark = (id: string) => marks.find((m) => m.elementId === id)?.text;

  it("tags every recognised box with its type, product and counts", () => {
    expect(mark("cache")).toBe("Cache (Redis)");
    expect(mark("app")).toBe("App server · ×3 instances");
  });

  it("labels every arrow with what it carries, including the inferred cache-aside", () => {
    expect(mark("e1")).toBe("every request");
    expect(mark("e3")).toBe("every request · on a cache miss");
    expect(mark("e4")).toBe("put · async, no wait");
  });

  it("marks ignored things with the reason", () => {
    expect(mark("junk")).toMatch(/^Not in the run: /);
    expect(mark("loose")).toMatch(/not attached/);
  });

  it("spells out each operation's path before Run, and says when nothing can serve it", () => {
    const lines = pathPreview(DesignGraph.parse(g), ops);
    expect(lines[0]).toMatchObject({ op: "get", unserved: false });
    expect(lines[0].path).toBe("c → app → (cache, then db on a miss)");
    expect(lines[1].path).toBe("c → app → (cache and q (async), then db on a miss)");
    const bare = pathPreview(DesignGraph.parse({ version: 1, nodes: [{ id: "c", type: "client", profile: "browser" }, { id: "a", type: "app_server", profile: "generic" }], edges: [{ id: "x", from: "c", to: "a" }] }), ops);
    expect(bare[0].unserved).toBe(true);
  });

  it("turns each suggestion into a one-tap card", () => {
    const s = suggest([...els, { id: "r", type: "rectangle" }, { id: "r_t", type: "text", containerId: "r", text: "Postgres" }] as CanvasElement[], { ops });
    expect(cardText(s.find((x) => x.kind === "node")!, (id) => id)).toEqual({ title: 'Treat "Postgres" as database (Postgres)?', verb: "Use it" });
  });
});
