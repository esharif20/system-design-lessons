// GH-105: rubric checks that the submitted design settles by itself. Code marks these before any
// model is asked (ADR 0005); the grader only sees what is left. A settler reads the graph and the
// scenario and returns a verdict with a plain critique, or nothing when it cannot decide.
import type { ComponentType, DesignGraph, GraphNode, Level, ScenarioHidden, ScenarioPublic } from "@/src/contracts";
import { getProfile } from "@/src/sim/catalogue";

export type Settled = { id: string; pass: boolean; critique: string; component?: string };
type Settler = (a: { graph: DesignGraph; scenario: ScenarioPublic }) => Omit<Settled, "id"> | undefined;

const readOps = (s: ScenarioPublic) => new Set(s.testCases.flatMap((t) => t.load.operations.filter((o) => o.kind === "read").map((o) => o.name)));

// Nodes a read request reaches from `from` over synchronous edges that carry a read op.
function reach(graph: DesignGraph, from: string[], reads: Set<string>): Set<string> {
  const carries = (e: DesignGraph["edges"][number]) => !e.async && (!e.ops || e.ops.some((o) => reads.has(o)));
  const seen = new Set(from);
  for (let todo = [...from]; todo.length; ) {
    const at = todo.pop()!;
    for (const e of graph.edges) if (e.from === at && carries(e) && !seen.has(e.to)) { seen.add(e.to); todo.push(e.to); }
  }
  return seen;
}

// A cache that read requests really pass through from the entry, with a database behind it: below it,
// or called on a miss by the node that called the cache. A cache off the read path does not count.
export function cacheOnReadPath(graph: DesignGraph, scenario: ScenarioPublic, reads = readOps(scenario)): { found: boolean; nodeId?: string } {
  const hasIn = new Set(graph.edges.map((e) => e.to));
  const entries = graph.nodes.filter((n) => !hasIn.has(n.id)).map((n) => n.id);
  const reached = reach(graph, entries, reads);
  const type = (id: string) => graph.nodes.find((n) => n.id === id)?.type;
  const dbIn = (ids: Iterable<string>) => [...ids].some((id) => type(id) === "database");
  for (const e of graph.edges) {
    if (type(e.to) !== "cache" || e.async || !reached.has(e.from) || (e.ops && !e.ops.some((o) => reads.has(o)))) continue;
    const below = dbIn(reach(graph, [e.to], reads));
    const onMiss = graph.edges.some((m) => m.missOf === e.id && dbIn(reach(graph, [m.to], reads)));
    if (below || onMiss) return { found: true, nodeId: e.to };
  }
  return { found: false };
}

// Keyed by rubric id; an item with no settler goes to the model as before.
const cacheSettlers: Record<string, Settler> = {
    r_cache: ({ graph, scenario }) => {
      const hit = cacheOnReadPath(graph, scenario);
      return hit.found
        ? { pass: true, critique: "The design reads through a cache on the read path.", component: hit.nodeId }
        : { pass: false, critique: "No cache sits on the read path, so every read goes to the database." };
    },
};

// The boxes one operation reaches from the clients, in the order its arrows reach them. `sync` stops
// where the caller gets its reply: at a queue, or at an async arrow. `avoid` leaves out a type of box,
// to ask whether the operation can get past without it.
function touches(graph: DesignGraph, op: string, { sync = false, avoid }: { sync?: boolean; avoid?: ComponentType } = {}): GraphNode[] {
  const byId = new Map(graph.nodes.filter((n) => n.type !== avoid).map((n) => [n.id, n]));
  const seen = new Set([...byId.values()].filter((n) => n.type === "client").map((n) => n.id));
  for (const at of seen) {
    if (sync && byId.get(at)!.type === "queue") continue;
    for (const e of graph.edges) if (e.from === at && byId.has(e.to) && !(sync && e.async) && (!e.ops || e.ops.includes(op))) seen.add(e.to);
  }
  return [...seen].map((id) => byId.get(id)!).filter((n) => n.type !== "client");
}
const oneOf = (nodes: GraphNode[], ...types: ComponentType[]) => nodes.find((n) => types.includes(n.type));

// The write reaches the database only through a queue. With no database on its path at all, or only
// an async arrow in between, the graph does not say how the work is kept, so the grader reads on.
const throughQueue = (op: string, pass: string, fail: string): Settler => ({ graph }) => {
  const waits = oneOf(touches(graph, op, { sync: true }), "database");
  if (waits) return { pass: false, critique: fail, component: waits.id };
  const queue = oneOf(touches(graph, op, { sync: true }), "queue");
  return queue && oneOf(touches(graph, op), "database") ? { pass: true, critique: pass, component: queue.id } : undefined;
};

// Every route to the protected boxes passes a limiter set below the rate that arrives. A limiter set
// above it refuses nothing in this scenario, and whether that is the point is for the grader.
const limited = (op: string, guarded: ComponentType[], pass: string, fail: string): Settler => ({ graph, scenario }) => {
  const past = oneOf(touches(graph, op, { avoid: "rate_limiter" }), ...guarded);
  // A queue holds the work back too, so a design with one is not a plain miss.
  if (past) return oneOf(touches(graph, op), "queue") ? undefined : { pass: false, critique: fail, component: past.id };
  const limiter = oneOf(touches(graph, op), "rate_limiter");
  if (!limiter || !oneOf(touches(graph, op), ...guarded)) return undefined;
  const limit = (limiter.params as { rps?: number }).rps ?? getProfile(limiter.type, limiter.profile).limitRps ?? Infinity;
  const arrives = Math.max(...scenario.testCases.map((t) => t.load.rps * (t.load.operations.find((o) => o.name === op)?.share ?? 0)));
  return limit < arrives ? { pass: true, critique: pass, component: limiter.id } : undefined;
};

// A CDN answers the read before any app server does, with something behind it to fill a miss.
const edgeFor = (graph: DesignGraph, op: string): GraphNode | undefined =>
  oneOf(touches(graph, op, { avoid: "cdn" }), "app_server") || !oneOf(touches(graph, op), "app_server") ? undefined : oneOf(touches(graph, op), "cdn");

const SETTLERS: Record<string, Record<string, Settler>> = {
  "slice.url-shortener.redirect-storm": cacheSettlers,
  "slice.player-profiles.launch-night": cacheSettlers, // GH-106: the twin shares the lesson
  // GH-112: only what the arrows and settings decide. A check that also turns on a reason, a key or a
  // trade-off (r_key, r_once, r_shard, ride hailing's r_limit) stays with the grader.
  "slice.ride-hailing.stadium-requests": {
    r_queue: throughQueue("request_ride", "Ride requests go into a queue, and matching happens behind it.", "A ride request waits for the database before the rider gets a reply, so accepting it is tied to matching it."),
  },
  "slice.notifications.sale-email": {
    r_queue: throughQueue("send", "Sends go into a queue, and the slow work happens behind it.", "A send waits for the database before the caller gets a reply, so no queue separates accepting it from delivering it."),
    // With only the log on a send's path, nothing there can say who has opted out. Any other store on it
    // might, and what it is for is in the words, so that goes to the grader.
    r_settings: ({ graph }) => {
      const stores = touches(graph, "send").filter((n) => n.type === "cache" || n.type === "database");
      const choices = new Set(touches(graph, "set_preference").map((n) => n.id));
      if (stores.length !== 1 || choices.has(stores[0].id)) return undefined;
      return { pass: false, critique: "A send goes from the request to the log without looking at anyone's choices, so a sale email still reaches people who have opted out.", component: stores[0].id };
    },
  },
  "slice.video-streaming.play-position": {
    r_async: throughQueue("save_position", "Saves go into a queue, and the history store is written behind it.", "A save waits for the history store to commit before the player gets a reply."),
    r_resume: ({ graph, scenario }) => {
      const hit = cacheOnReadPath(graph, scenario, new Set(["resume"]));
      if (hit.found) return { pass: true, critique: "Resume reads a cache first, with the store behind it.", component: hit.nodeId };
      const reads = touches(graph, "resume", { sync: true });
      const store = oneOf(reads, "database");
      // A second store kept for resume can be the fast copy, and a cache with no fallback needs a closer look.
      const shared = store && touches(graph, "save_position").some((n) => n.id === store.id);
      return shared && !oneOf(reads, "cache") ? { pass: false, critique: "Resume reads the same store that takes every save, with no faster copy in front.", component: store.id } : undefined;
    },
  },
  "slice.ticketing.event-page": {
    r_room: limited("hold_seat", ["database"], "A limiter holds back hold attempts before they reach the database.", "Every hold attempt reaches the database, with nothing in front to make buyers wait."),
    r_edge: ({ graph, scenario }) => {
      const edge = edgeFor(graph, "view_page")?.id ?? cacheOnReadPath(graph, scenario, new Set(["view_page"])).nodeId;
      if (edge) return { pass: true, critique: "The event page is served from a stored copy, with the service behind it for a miss.", component: edge };
      return oneOf(touches(graph, "view_page"), "cdn", "cache") ? undefined : { pass: false, critique: "No CDN or cache is on the event page's path, so each view is built again." };
    },
  },
  "slice.rate-limiter.runaway-client": {
    r_limit: limited("noisy", ["app_server", "database"], "A limiter refuses the looping client's excess before it reaches the app servers.", "The looping client's requests reach the app servers with no limiter in front."),
  },
  "slice.search-autocomplete.prefix-surge": {
    r_edge: ({ graph }) => {
      const edge = edgeFor(graph, "suggest");
      if (edge) return { pass: true, critique: "A CDN answers suggestions before they reach the app servers.", component: edge.id };
      return oneOf(touches(graph, "suggest"), "cdn") ? undefined : { pass: false, critique: "No CDN is on the suggestion path, so every keystroke reaches your servers." };
    },
  },
  "slice.metrics-monitoring.flush-burst": {
    r_store: ({ graph }) => {
      const stores = touches(graph, "ingest").filter((n) => n.type === "database");
      if (stores.length && stores.every((n) => n.profile === "cassandra")) return { pass: true, critique: "Measurements go to a store that takes writes by appending them.", component: stores[0].id };
      const byRow = stores.find((n) => n.profile === "postgres" || n.profile === "mysql");
      return byRow && stores.length === 1 ? { pass: false, critique: "Measurements go to a database that commits them row by row.", component: byRow.id } : undefined;
    },
  },
  "slice.unique-id-generator.order-ids": {
    r_local: ({ graph }) => {
      const path = touches(graph, "next_id", { sync: true });
      const call = oneOf(path, "database", "cache", "queue");
      if (call) return { pass: false, critique: "Making an ID calls another component, so each order waits for it.", component: call.id };
      const servers = path.filter((n) => n.type === "app_server");
      // Two kinds of app server may be one calling the other for its IDs.
      return servers.length === 1 ? { pass: true, critique: "The order servers make IDs with no call to anything else.", component: servers[0].id } : undefined;
    },
  },
  "slice.ai-assistant.model-bill": {
    r_route: ({ graph, scenario }) => {
      const models = (op: string) => touches(graph, op).filter((n) => n.type === "llm_call");
      const [simple, hard] = [models("simple"), models("hard")];
      if (!simple.length || !hard.length) return undefined;
      const profiles = (ns: GraphNode[]) => new Set(ns.map((n) => n.profile));
      const [s, h] = [profiles(simple), profiles(hard)];
      if (s.size === 1 && h.size === 1 && [...s][0] === [...h][0]) return { pass: false, critique: "Simple and hard questions go to the same model.", component: hard[0].id };
      // The scenario names the models that answer a hard question well enough.
      const able = scenario.testCases[0].load.operations.find((o) => o.name === "hard")?.profiles;
      const split = [...s].every((p) => !h.has(p)) && [...h].every((p) => !able || able.includes(p));
      return split ? { pass: true, critique: "Simple questions go to one model and hard ones to another.", component: simple[0].id } : undefined;
    },
  },
};

// The scenario id can carry a level or a seed ("slice.<p>.<s>.<level>@2"); the base id keys the settlers.
const baseId = (id: string) => id.replace(/@\d+$/, "").replace(/\.(mid|senior|staff)$/, "");

export function settleChecks(scenario: ScenarioPublic, hidden: ScenarioHidden, graph: DesignGraph): Settled[] {
  const table = SETTLERS[baseId(hidden.id)];
  if (!table) return [];
  return hidden.rubric.flatMap((r) => {
    const verdict = table[r.id]?.({ graph, scenario });
    return verdict ? [{ id: r.id, ...verdict }] : [];
  });
}

// What a pass looks like at the learner's level, or nothing when none was written for it.
export const barFor = (item: { bars?: Partial<Record<Level, string>> }, level: Level = "mid"): string | undefined => item.bars?.[level];
