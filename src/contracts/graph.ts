// The design graph: what the whiteboard produces, what reference solutions are written in, what the
// simulator runs and what the reviewer reads through read_canvas.
import { z } from "zod";
import { ComponentParams, ComponentType, PROFILES, Protocol } from "./components";

export const GraphNode = z
  .object({
    id: z.string().min(1),
    type: ComponentType,
    profile: z.string().min(1), // one of PROFILES[type]
    label: z.string().optional(),
    params: z.record(z.string(), z.number()).default({}),
  })
  .superRefine((n, ctx) => {
    const profiles: readonly string[] = PROFILES[n.type];
    if (!profiles.includes(n.profile)) {
      ctx.addIssue({ code: "custom", path: ["profile"], message: `unknown profile ${n.profile} for ${n.type}` });
    }
    const parsed = ComponentParams[n.type].safeParse(n.params);
    if (!parsed.success) ctx.addIssue({ code: "custom", path: ["params"], message: parsed.error.message });
  });
export type GraphNode = z.infer<typeof GraphNode>;

// Request flow is from -> to. At a node, the request is served, then its matching outgoing edges
// run: edges sharing an `order` run in parallel, groups run in ascending order, and the node
// replies when every sync edge has replied. Async edges are fire-and-forget: the caller never waits.
// Into a queue, the work is held once it lands; a queue that is down loses it. Into any other box nothing
// holds it, so it is lost if that box is down or full, and how late it finishes is reported as queue lag.
// A request whose async work is lost counts as an error.
// Cache nodes take downstream edges only on a miss. Queue nodes reply after enqueueing; consumers
// take downstream edges later and that time is reported as queue lag, not request latency. A message
// whose call fails because a box is down stays on the queue and is tried again until it goes through.
export const GraphEdge = z.object({
  id: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  protocol: Protocol.default("http1_json"),
  ops: z.array(z.string()).optional(), // operation names that take this edge; absent = all
  fanout: z.number().int().positive().default(1), // parallel calls per request along this edge
  order: z.number().int().nonnegative().default(0),
  async: z.boolean().default(false),
  // Cache-aside: this edge runs only when the call along edge `missOf` (an earlier order group from
  // the same node, to a cache) missed. The whiteboard converter sets it when a node calls both a
  // cache and the store behind it.
  missOf: z.string().optional(),
});
export type GraphEdge = z.infer<typeof GraphEdge>;

export const DesignGraph = z.object({
  version: z.literal(1),
  nodes: z.array(GraphNode),
  edges: z.array(GraphEdge),
});
export type DesignGraph = z.infer<typeof DesignGraph>;

// Canonical JSON: nodes and edges sorted by id, object keys sorted, so the hash ignores order.
export function canonicalGraph(g: DesignGraph): string {
  const sortKeys = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sortKeys)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v as object)
              .sort()
              .map((k) => [k, sortKeys((v as Record<string, unknown>)[k])]),
          )
        : v;
  const byId = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return JSON.stringify(sortKeys({ version: g.version, nodes: byId(g.nodes), edges: byId(g.edges) }));
}

// cyrb53: small, synchronous, same result in the browser, a Worker and Node. Not cryptographic.
export function cyrb53(str: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

// Parses first so defaults are filled in, and ignores labels: the same design always hashes the same.
export function graphHash(g: unknown): string {
  const parsed = DesignGraph.parse(g);
  return cyrb53(canonicalGraph({ ...parsed, nodes: parsed.nodes.map(({ label: _label, ...n }) => n) }));
}

// Cache key for results: the design, the whole test case (so a 10x variant never reuses the base
// result) and the seed.
export function resultKey(g: unknown, testCase: unknown, seed: number): string {
  return `${graphHash(g)}:${cyrb53(JSON.stringify(testCase))}:${seed}`;
}
