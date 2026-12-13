// GH-116, lane c: the full designs of search, the assistant, ticketing and ride-hailing, held to the
// GH-115 rule and to what its review added. Every box either fails a check when it goes, or is listed in
// reviewOnly with the reason the run cannot test it; the cheapest way round a box is tried, not only its
// removal; and no weaker design is kept out by the budget alone.
import { describe, expect, it } from "vitest";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { billFor } from "@/src/sim/bill";
import { simulate } from "@/src/sim/des";
import { variantId } from "@/src/scenario/variants/core";
import { oneBreak } from "@/src/slices/oneBreak";
import { dropped, failed, joined, merged, set } from "./designEdits";
import { loadScenario } from "./index";
import { sliceId } from "./slices";

type Edit = (g: DesignGraph) => DesignGraph;
type Row = {
  product: string;
  slice: string;
  tested: string[];
  // Smaller designs that try to do the same work, and the check that turns each down with no budget set.
  needs: { what: string; edits: Edit[]; check: string; requests?: number }[];
  // Smaller designs that pass every check: why those boxes are marked as reviewed.
  spare: { label: string; what: string; edit: Edit }[];
  // Each weaker reference at every size worth trying, and the check it still fails.
  weak: { id: string; scaled: Edit[]; check: string }[];
};

// The box goes, and whoever called it sends straight to `to` without waiting.
const direct = (g: DesignGraph, id: string, to: string): DesignGraph => {
  const into = g.edges.filter((e) => e.to === id);
  const rest = dropped(g, id);
  return { ...rest, edges: [...rest.edges, ...into.map((e) => ({ ...e, to, async: true }))] };
};
// Every mix of the sizes given for each box.
const sizes = (by: Record<string, Record<string, number>[]>): Edit[] =>
  Object.entries(by).reduce<Edit[]>((all, [id, options]) => all.flatMap((f) => options.map((p): Edit => (g) => set(f(g), id, p))), [(g) => g]);

const SHARDS = [{ shards: 2 }, { shards: 6 }, { shards: 12 }];
const STORES = [{ replicas: 1, shards: 1 }, { replicas: 3, shards: 1 }, { replicas: 3, shards: 12 }];
const SERVERS = [{ instances: 4 }, { instances: 12 }];

const ROWS: Row[] = [
  {
    product: "search-autocomplete", slice: "prefix-surge",
    tested: ["Edge cache", "Suggest service", "Popular prefixes", "Suggestion index", "Search log queue", "Search counter", "Search counts"],
    needs: [
      { what: "the edge, however many shards and servers stand behind Redis", edits: sizes({ idx: SHARDS, app: SERVERS }).map((f) => (g) => f(joined(g, "cdn"))), check: "suggest_p99" },
      { what: "Redis behind the edge, however many shards the index has", edits: sizes({ idx: SHARDS }).map((f) => (g) => f(dropped(g, "cache"))), check: "suggest_p99" },
      { what: "the queue: a log service that waits for the count loses searches", edits: [(g) => joined(g, "queue")], check: "errors" },
      { what: "the queue even when searches go straight to the counters without waiting", edits: [{ instances: 4 }, { instances: 12 }].map((p) => (g) => set(direct(g, "queue", "counter"), "counter", p)), check: "errors" },
      { what: "the search counter: a queue cannot write the counts itself", edits: [(g) => joined(g, "counter")], check: "errors" },
      { what: "counters of their own: the ranking job cannot count as well", edits: [(g) => merged(g, "counter", "builder")], check: "log_lag", requests: 50_000 },
    ],
    spare: [
      { label: "Load balancer", what: "no balancer", edit: (g) => joined(g, "lb") },
      { label: "Log service", what: "searches logged by the suggest service", edit: (g) => merged(g, "logger", "app") },
      { label: "Ranking job", what: "lists rebuilt by the search counters", edit: (g) => merged(g, "builder", "counter") },
    ],
    weak: ["every-keystroke", "redis-in-front"].flatMap((id) => ["suggest_p99", "errors"].map((check) => ({ id, check, scaled: sizes({ idx: SHARDS, app: SERVERS, db: [{ replicas: 1, shards: 1 }, { replicas: 3, shards: 4 }] }) }))),
  },
  {
    product: "ai-assistant", slice: "model-bill",
    tested: ["Assistant service", "Conversations", "Small model", "Large model", "Handover queue", "Handover worker", "Support desk"],
    needs: [
      { what: "the small model, however many calls the large one takes at once", edits: [50, 400].map((concurrency) => (g) => set(merged(g, "small", "big"), "big", { concurrency })), check: "simple_p99" },
      { what: "the large model: the small one leaves hard questions unanswered", edits: [(g) => merged(g, "big", "small")], check: "errors" },
      { what: "the queue: a service that waits for the desk loses handovers", edits: [(g) => joined(g, "queue")], check: "errors" },
      { what: "the queue even when handovers go straight to the worker without waiting", edits: [{ instances: 1 }, { instances: 12 }].map((p) => (g) => set(direct(g, "queue", "worker"), "worker", p)), check: "errors" },
      { what: "the handover worker: a queue cannot open the case itself", edits: [(g) => joined(g, "worker")], check: "errors" },
      { what: "a desk of its own: in the conversations store an outage stops the answers too", edits: sizes({ store: [{ replicas: 1, shards: 1 }, { replicas: 3, shards: 4 }] }).map((f) => (g) => f(merged(g, "desk", "store"))), check: "errors" },
    ],
    spare: [
      { label: "Gateway", what: "no gateway", edit: (g) => joined(g, "gateway") },
      { label: "Customer limit", what: "no limit", edit: (g) => joined(g, "limit") },
      { label: "Load balancer", what: "no balancer", edit: (g) => joined(g, "lb") },
      { label: "Usage ledger", what: "no ledger", edit: (g) => dropped(dropped(g, "ledger"), "usage") },
      { label: "Usage worker", what: "usage added up by the handover worker", edit: (g) => merged(g, "usage", "worker") },
    ],
    weak: ["one-model", "answer-cache"].flatMap((id) => ["simple_p99", "errors"].map((check) => ({ id, check, scaled: sizes({ app: SERVERS, big: [{ concurrency: 50 }, { concurrency: 400 }], db: [{ replicas: 1, shards: 1 }, { replicas: 3, shards: 4 }] }) }))),
  },
  {
    product: "ticketing", slice: "event-page",
    tested: ["Waiting room", "Event service", "Page and seat map", "Seats and holds", "Paid orders queue", "Ticket issuer", "Orders"],
    needs: [
      { what: "the waiting room: the seats store cannot commit every attempt", edits: [(g) => joined(g, "room")], check: "hold_p99" },
      { what: "the cache, however many replicas the seats store has: they go down with it", edits: STORES.map((p) => (g) => set(dropped(g, "cache"), "db", p)), check: "errors" },
      { what: "the queue: a service that waits for the order to be written loses payments", edits: [(g) => joined(g, "queue")], check: "errors" },
      { what: "the queue even when payments go straight to the ticket issuer without waiting", edits: [{ instances: 2 }, { instances: 12 }].map((p) => (g) => set(direct(g, "queue", "worker"), "worker", p)), check: "errors" },
      { what: "the ticket issuer: a queue cannot record the orders itself", edits: [(g) => joined(g, "worker")], check: "errors" },
      { what: "a store of its own for orders: with the seats, an outage takes the holds as well", edits: STORES.map((p) => (g) => set(merged(g, "orders", "db"), "db", p)), check: "errors" },
    ],
    spare: [
      { label: "Gateway", what: "no gateway", edit: (g) => joined(g, "gateway") },
      { label: "Load balancer", what: "no balancer", edit: (g) => joined(g, "lb") },
      { label: "Booking service", what: "holds and payments in the event service, with the same servers", edit: (g) => set(merged(g, "booking", "app"), "app", { instances: 14 }) },
    ],
    weak: ["replicas", "cached"].map((id) => ({ id, check: "errors", scaled: sizes({ app: [{ instances: 20 }, { instances: 60 }], db: STORES }) })),
  },
  {
    product: "ride-hailing", slice: "stadium-requests",
    tested: ["Ride service", "Ride status", "Ride requests", "Matchers", "Rides and drivers", "Driver positions"],
    needs: [
      { what: "the status cache, however the database is scaled: without it riders hear nothing while the database is down", edits: STORES.map((p) => (g) => set(dropped(g, "cache"), "db", p)), check: "errors" },
      { what: "the queue: a service that waits for the claim loses requests, however the database is scaled", edits: STORES.map((p) => (g) => set(joined(g, "queue"), "db", p)), check: "errors" },
      { what: "the queue even when requests go straight to the matchers without waiting", edits: [{ instances: 10 }, { instances: 40 }].map((p) => (g) => set(direct(g, "queue", "worker"), "worker", p)), check: "errors" },
      { what: "the matchers: a queue cannot claim a driver itself", edits: [(g) => joined(g, "worker")], check: "errors" },
      { what: "a store of its own for positions: in the status cache they are lost with it", edits: [{ instances: 2 }, { instances: 6 }].map((p) => (g) => set(merged(g, "geo", "cache"), "cache", p)), check: "errors" },
    ],
    spare: [
      { label: "Retry limit", what: "no retry limit", edit: (g) => joined(g, "limit") },
      { label: "Gateway", what: "no gateway", edit: (g) => joined(g, "gw") },
      { label: "Load balancer", what: "no balancer", edit: (g) => joined(g, "lb") },
      { label: "Location service", what: "positions taken by the ride service", edit: (g) => merged(g, "loc", "app") },
    ],
    // The limit is raised with the rest, so refusing the crowd is not what fails the second one.
    weak: ["synchronous", "shed"].map((id) => ({ id, check: "errors", scaled: sizes({ app: [{ instances: 16 }, { instances: 60 }], db: STORES, limit: [{ rps: 3000 }, { rps: 60_000 }] }) })),
  },
];

const SEEDS = [1, 2, 3];
const VARIANTS = [1, 2, 3];
const onSeeds = (cases: TestCase[]) => SEEDS.flatMap((seed) => cases.map((tc) => ({ ...tc, seed })));
const unbudgeted = (cases: TestCase[]) => cases.map((tc) => ({ ...tc, invariants: tc.invariants.filter((i) => i.kind !== "monthly_cost_below") }));
// Whether some case misses this check. The cases with an outage go first, as they turn most designs down.
const fails = (g: DesignGraph, cases: TestCase[], check: string, requests?: number) =>
  [...cases].sort((a, b) => b.failures.length - a.failures.length).some((tc) => failed(g, [tc], requests).includes(check));

describe.each(ROWS)("the full design of $product", ({ product, slice, tested, needs, spare, weak }) => {
  const at = (v: number) => loadScenario(variantId(sliceId(product, slice, "mid"), v));
  const refOf = (x: ReturnType<typeof at>, id: string) => x.referenceSolutions.find((r) => r.id === id)!.graph;
  const s = at(1);
  const full = refOf(s, "full-design");
  const boxes = full.nodes.filter((n) => n.type !== "client");

  it("is the best reference, and every box is tested or has a reason", () => {
    expect([...s.referenceSolutions].sort((a, b) => b.rank - a.rank)[0].id).toBe("full-design");
    expect(boxes.length).toBeGreaterThanOrEqual(9);
    expect(boxes.length).toBeLessThanOrEqual(12);
    for (const r of s.reviewOnly!) {
      expect(boxes.find((n) => n.label === r.label)?.type, r.label).toBe(r.type);
      expect(r.why.length, r.label).toBeGreaterThan(40);
    }
    const reviewed = new Set(s.reviewOnly!.map((r) => r.label));
    expect(boxes.map((n) => n.label!).filter((l) => !reviewed.has(l))).toEqual(tested);
    expect(spare.map((x) => x.label).sort()).toEqual([...reviewed].sort());
    expect(weak.map((w) => w.id)).toEqual(expect.arrayContaining(s.referenceSolutions.map((r) => r.id).filter((id) => id !== "full-design")));
  });

  it.each(tested)("fails a check without the %s", (label) => {
    expect(failed(dropped(full, boxes.find((n) => n.label === label)!.id), unbudgeted(s.testCases))).not.toEqual([]);
  });
  it.each(needs)("needs $what", ({ edits, check, requests }) => {
    for (const v of VARIANTS) for (const seed of SEEDS) for (const [i, edit] of edits.entries()) {
      const x = at(v);
      expect(fails(edit(refOf(x, "full-design")), unbudgeted(x.testCases).map((tc) => ({ ...tc, seed })), check, requests), `variant ${v}, seed ${seed}, size ${i}`).toBe(true);
    }
  }, 300_000);
  it.each(spare.flatMap((x) => VARIANTS.map((v) => ({ ...x, v }))))("still passes with $what, so $label is marked as reviewed (variant $v)", ({ edit, v }) => {
    const x = at(v);
    const g = edit(refOf(x, "full-design"));
    expect(failed(g, onSeeds(x.testCases))).toEqual([]);
    expect(failed(g, x.testCases, 50_000), "long run").toEqual([]); // each case's own seed
  }, 60_000);

  it.each(weak)("$id fails $check at every size, with no budget to stop it", ({ id, scaled, check }) => {
    for (const v of VARIANTS) for (const [i, scale] of scaled.entries()) {
      const x = at(v);
      expect(fails(scale(refOf(x, id)), unbudgeted(x.testCases), check), `variant ${v}, size ${i}`).toBe(true);
    }
  }, 300_000);

  it.each(VARIANTS.flatMap((v) => SEEDS.map((seed) => ({ v, seed }))))("holds every case (variant $v, seed $seed)", ({ v, seed }) => {
    const x = at(v);
    for (const m of [4000, 5000, 50_000]) expect(failed(refOf(x, "full-design"), x.testCases.map((tc) => ({ ...tc, seed })), m), `${m} requests`).toEqual([]);
  }, 60_000);
  it.each(VARIANTS)("breaks at the same load within one step on seeds 1 to 3 (variant %i)", async (v) => {
    const x = at(v);
    const b = await oneBreak(refOf(x, "full-design"), x.testCases, async (g, tc, maxRequests) => simulate(g, tc, { maxRequests }), SEEDS);
    expect(b.at).toBeGreaterThan(1);
    expect(b.strays).toEqual([]);
  }, 120_000);
});

// What ticketing's note says of an edge cache: it works, for a little more, and the design holds without it.
describe("an edge cache on ticketing", () => {
  const cost = (g: DesignGraph, tc: TestCase) => billFor(g, tc).cellsGbp; // the boxes; every design sends the same data out
  // The edge in front of the balancer, answering these reads.
  const edged = (g: DesignGraph, ops: string[]): DesignGraph => {
    const reads = g.edges.find((e) => e.id === "e_client_lb")!;
    const left = reads.ops!.filter((o) => !ops.includes(o));
    return {
      ...g,
      nodes: [...g.nodes, { id: "cdn", type: "cdn", profile: "cloudfront", params: { hitRate: 0.95 } }],
      edges: [...g.edges.filter((e) => e !== reads), ...(left.length ? [{ ...reads, ops: left }] : []), { ...reads, id: "e_client_cdn", to: "cdn", ops }, { ...reads, id: "e_cdn_lb", from: "cdn", ops }],
    };
  };
  it.each(Array.from({ length: 9 }, (_, i) => i + 1))("passes, and adds a little to the cost (variant %i)", (v) => {
    const s = loadScenario(variantId(sliceId("ticketing", "event-page", "mid"), v));
    const full = s.referenceSolutions.find((r) => r.id === "full-design")!.graph;
    const [rush] = s.testCases;
    const page = edged(full, ["view_page"]);
    const instead = dropped(edged(full, ["view_page", "seat_map"]), "cache");
    for (const g of [page, instead]) expect(failed(g, s.testCases)).toEqual([]);
    const more = (g: DesignGraph) => cost(g, rush) / cost(full, rush) - 1;
    expect(more(page)).toBeGreaterThan(0.045); // "about 5 to 10%"
    expect(more(page)).toBeLessThan(0.105);
    expect(more(instead)).toBeGreaterThan(0);
    expect(more(instead)).toBeLessThan(0.25); // "up to a quarter more"
  }, 60_000);
});
