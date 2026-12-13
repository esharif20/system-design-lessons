// GH-116, lane w: the full designs of four more problems, held to the GH-115 rule. Every box either
// fails a check when it goes, or is listed in reviewOnly with the reason the run cannot test it.
import { describe, expect, it } from "vitest";
import type { DesignGraph } from "@/src/contracts";
import { simulate } from "@/src/sim/des";
import { variantId } from "@/src/scenario/variants/core";
import { breakingPoint } from "@/src/slices/sweep";
import { dropped, failed, joined, merged, set } from "./designEdits";
import { loadHidden } from "./hidden";
import { loadScenario } from "./index";
import { sliceId } from "./slices";

type Smaller = { what: string; edit: (g: DesignGraph) => DesignGraph };
type Row = {
  product: string;
  slice: string;
  size: [number, number]; // how many boxes the full design may have
  tested: string[];
  // Smaller or weaker designs that do the same work, and the check that turns each one down.
  needs: (Smaller & { check: string; requests?: number })[];
  // Smaller designs that pass every check: why those boxes are marked as reviewed.
  spare: (Smaller & { label: string })[];
};

// The rate limiter with its queue gone: the rules service sends a change somewhere itself.
const pushedTo = (g: DesignGraph, to: string, async: boolean): DesignGraph => {
  const e = g.edges.find((x) => x.id === "e_changed")!;
  const less = dropped(g, "changes");
  return { ...less, edges: [...less.edges, { ...e, to, async }] };
};

// Notifications with one of its queues gone: the service hands the work to that queue's worker itself.
const handed = (g: DesignGraph, queue: string, worker: string, async: boolean): DesignGraph => {
  const e = g.edges.find((x) => x.to === queue)!;
  const less = dropped(g, queue);
  return { ...less, edges: [...less.edges, { ...e, to: worker, async }] };
};
// Every request in one queue, and one database behind it: the smallest design that looks as if it works.
const oneQueue = (g: DesignGraph): DesignGraph => {
  const less = ["fast", "urgent", "optouts", "seen", "prefs"].reduce(dropped, g);
  return { ...less, edges: less.edges.map((e) => ({ ...e, ops: undefined })) };
};

const ROWS: Row[] = [
  {
    product: "rate-limiter", slice: "runaway-client", size: [8, 12],
    tested: ["Per-client limit", "Client counters", "API servers", "Data", "Limit changes"],
    needs: [
      { what: "the limiter: without it the loop reaches the gateway", edit: (g) => joined(g, "rl"), check: "normal_p99" },
      { what: "a limit the API can carry: at 20,000 a second the loop still swamps it", edit: (g) => set(g, "rl", { rps: 20_000 }), check: "normal_p99" },
      { what: "the API servers' own pool: the rules service cannot take their work too", edit: (g) => merged(g, "app", "rules"), check: "normal_p99" },
      // An operation is served by any one of the boxes it names, so the two between them name both: the
      // loop's admitted requests need an API server, and the normal ones the database.
      { what: "the API servers: a gateway cannot run the product's own code", edit: (g) => merged(g, "app", "gateway"), check: "answered" },
      { what: "a path for changing limits: without the rules service nothing saves one", edit: (g) => dropped(g, "rules"), check: "change_p99" },
      { what: "the new limit beside the counters: saved and never copied, it changes nothing", edit: (g) => dropped(dropped(g, "changes"), "pusher"), check: "errors" },
      { what: "the queue: sent to the counters without waiting, a change is lost while they are down", edit: (g) => pushedTo(dropped(g, "pusher"), "counts", true), check: "errors" },
      { what: "the queue: waiting for the counters, staff get an error while they are down", edit: (g) => pushedTo(dropped(g, "pusher"), "counts", false), check: "errors" },
      { what: "the queue: handed straight to the worker, a change is still lost", edit: (g) => pushedTo(g, "pusher", true), check: "errors" },
      { what: "a worker: the queue cannot write to the counters itself", edit: (g) => joined(g, "pusher"), check: "errors" },
    ],
    spare: [
      { label: "Edge load balancer", what: "no balancer", edit: (g) => joined(g, "lb") },
      { label: "Gateway", what: "no gateway", edit: (g) => joined(g, "gateway") },
      { label: "Rules service", what: "limits saved by the API servers", edit: (g) => merged(g, "rules", "app") },
      { label: "Rules", what: "rules kept in the main database", edit: (g) => merged(g, "rulesdb", "db") },
      { label: "Limit pusher", what: "new limits copied by the API servers", edit: (g) => merged(g, "pusher", "app") },
    ],
  },
  {
    product: "notifications", slice: "sale-email", size: [8, 12],
    tested: ["Notification service", "Send queue", "Urgent queue", "Senders", "Urgent senders", "Preferences", "Notification log"],
    needs: [
      { what: "the service: a gateway cannot run the product's own code", edit: (g) => merged(g, "app", "gateway"), check: "errors" },
      { what: "the send queue: waiting for the senders, the burst backs up to the caller", edit: (g) => handed(g, "bulk", "sender", false), check: "send_p99" },
      { what: "the send queue: handed straight to the senders, a send is lost while the log is down", edit: (g) => handed(g, "bulk", "sender", true), check: "errors" },
      { what: "a queue for urgent ones too: handed straight to their senders, they are lost", edit: (g) => handed(g, "fast", "urgent", true), check: "errors" },
      { what: "a queue for urgent ones too: waiting for their senders, the caller gets an error", edit: (g) => handed(g, "fast", "urgent", false), check: "errors" },
      { what: "senders: the queue cannot write to the log itself", edit: (g) => joined(g, "sender"), check: "errors" },
      { what: "senders of their own: the service cannot deliver while callers wait", edit: (g) => merged(handed(g, "bulk", "sender", false), "sender", "app"), check: "send_p99" },
      { what: "a queue for urgent ones: in the sale's queue, a code waits behind the sale", edit: (g) => merged(g, "fast", "bulk"), check: "urgent_lag" },
      { what: "senders for urgent ones: a bad sale email that crashes a shared pool stops the codes too", edit: (g) => merged(g, "urgent", "sender"), check: "urgent_lag" },
      { what: "a database of their own for preferences: in the log they go down with it", edit: (g) => merged(g, "prefs", "log"), check: "errors" },
      { what: "a direct path for settings: one queue for everything answers before it has read them", edit: oneQueue, check: "errors" },
    ],
    spare: [
      { label: "Gateway", what: "no gateway", edit: (g) => joined(g, "gateway") },
      { label: "Opt-out list", what: "opt-outs read from Preferences", edit: (g) => merged(g, "optouts", "prefs") },
      { label: "Sent already", what: "sent ids kept beside the opt-outs", edit: (g) => merged(g, "seen", "optouts") },
    ],
  },
];

describe.each(ROWS)("the full design of $product", ({ product, slice, size, tested, needs, spare }) => {
  const at = (v: number) => loadScenario(variantId(sliceId(product, slice, "mid"), v));
  const best = (s: ReturnType<typeof at>) => s.referenceSolutions.find((r) => r.id === "full-design")!.graph;
  const s = at(1);
  const full = best(s);
  const review = s.reviewOnly!;
  const boxes = full.nodes.filter((n) => n.type !== "client");

  it("is the best reference, and every box is tested or has a reason", () => {
    expect(Math.max(...s.referenceSolutions.map((r) => r.rank))).toBe(s.referenceSolutions.find((r) => r.id === "full-design")!.rank);
    expect(boxes.length).toBeGreaterThanOrEqual(size[0]);
    expect(boxes.length).toBeLessThanOrEqual(size[1]);
    for (const r of review) {
      expect(boxes.find((n) => n.label === r.label)?.type, r.label).toBe(r.type);
      expect(r.why.length, r.label).toBeGreaterThan(40);
    }
    const reviewed = new Set(review.map((r) => r.label));
    expect(boxes.map((n) => n.label!).filter((l) => !reviewed.has(l))).toEqual(tested);
    expect(spare.map((x) => x.label).sort()).toEqual([...reviewed].sort());
  });

  it.each(tested)("fails a check without the %s", (label) => {
    expect(failed(dropped(full, boxes.find((n) => n.label === label)!.id), s.testCases)).not.toEqual([]);
  });
  it.each(needs)("needs $what", ({ edit, check, requests }) => {
    for (const seed of [1, 2, 3]) expect(failed(edit(full), s.testCases.map((tc) => ({ ...tc, seed })), requests)).toContain(check);
  }, 60_000);
  // The other half of the promise: these really do make no difference to the run.
  it.each(spare)("still passes with $what, so $label is marked as reviewed", ({ edit }) => {
    expect(failed(edit(full), s.testCases)).toEqual([]);
  });

  it.each([1, 2, 3])("breaks at the same load within one step on seeds 1 to 3 (variant %i)", async (v) => {
    const x = at(v);
    const found: number[] = [];
    for (const seed of [1, 2, 3]) found.push((await breakingPoint(best(x), x.testCases.map((tc) => ({ ...tc, seed })), async (g, tc, maxRequests) => simulate(g, tc, { maxRequests }))).at!);
    expect(Math.min(...found)).toBeGreaterThan(1);
    expect(Math.max(...found) - Math.min(...found), found.join()).toBeLessThanOrEqual(0.1 + 1e-9);
  }, 60_000);
});

// The limiter once had a single count, so the loop had to be sent to it alone and everyone else around it.
describe("the rate limiter in front of all the traffic", () => {
  const at = (v: number) => loadScenario(variantId(sliceId("rate-limiter", "runaway-client", "mid"), v));
  const full = (v: number) => at(v).referenceSolutions.find((r) => r.id === "full-design")!.graph;
  const onSeeds = (v: number) => [1, 2, 3].flatMap((seed) => at(v).testCases.map((tc) => ({ ...tc, seed })));
  it.each([1, 2, 3])("takes every operation on one path, with no way round (variant %i)", (v) => {
    const g = full(v);
    const into = g.edges.filter((e) => e.from === "client" || e.from === "lb" || e.from === "rl");
    expect(into.every((e) => e.ops === undefined)).toBe(true);
    expect(g.edges.filter((e) => e.to === "gateway").map((e) => e.from)).toEqual(["rl"]);
    expect(failed(g, onSeeds(v))).toEqual([]);
  });
  it.each([1, 2, 3])("refuses the looping client and nobody else (variant %i)", (v) => {
    for (const tc of at(v).testCases) for (const seed of [1, 2, 3]) {
      const { ops } = simulate(full(v), { ...tc, seed }, { maxRequests: 20_000 });
      expect(ops.normal.errorRate, tc.id).toBe(0);
      if (ops.noisy) expect(ops.noisy.errorRate, tc.id).toBeGreaterThan(0.9);
    }
  });
  it("needs the limit to be each client's: counted together, the normal clients are refused as well", () => {
    const together = onSeeds(1).map((tc) => ({ ...tc, load: { ...tc.load, operations: tc.load.operations.map(({ clients: _clients, ...o }) => (void _clients, o)) } }));
    expect(failed(full(1), together)).toEqual(expect.arrayContaining(["answered", "errors"]));
  });
});

describe("the rate limiter's weaker designs, scaled up", () => {
  const at = (v: number) => loadScenario(variantId(sliceId("rate-limiter", "runaway-client", "mid"), v));
  const graphOf = (x: ReturnType<typeof at>, id: string) => x.referenceSolutions.find((r) => r.id === id)!.graph;
  const grown = (g: DesignGraph, instances: number, shards: number, replicas: number) => set(set(g, "app", { instances }), "db", { shards, replicas });

  // Up to 16 API servers, eight times the full design's two, with no budget to stop them: the loop
  // doubled still swamps every one, and it is the normal clients' own check that says so.
  it.each([1, 2, 3])("still keep normal clients waiting with up to 16 API servers (variant %i)", (v) => {
    const x = at(v);
    const loop = x.testCases.filter((tc) => tc.id === "loop-doubles");
    for (const weak of ["no-limit", "scale-out"]) for (const instances of [8, 12, 16]) for (const shards of [1, 2, 4]) for (const replicas of [1, 2, 3])
      expect(failed(grown(graphOf(x, weak), instances, shards, replicas), loop), `${weak}: ${instances} servers, ${shards} shards, ${replicas} replicas`).toContain("normal_p99");
  }, 120_000);

  // Past that, enough hardware really can serve the loop, and only the bill says no. That is fair here
  // and not a trick: the point of a limiter is not to pay for serving a client that is out of control.
  it.each([1, 2, 3])("serve the loop with 24 servers or more, and only the budget turns them down (variant %i)", (v) => {
    const x = at(v);
    const big = failed(grown(graphOf(x, "no-limit"), 32, 4, 3), x.testCases.filter((tc) => tc.id !== "counters-down"));
    expect(big).not.toContain("normal_p99");
    expect(big).toContain("budget");
  }, 60_000);

  it.each([1, 2, 3])("while the full design holds every case on every seed (variant %i)", (v) => {
    const x = at(v);
    for (const m of [4000, 5000, 50_000]) for (const seed of [1, 2, 3]) expect(failed(graphOf(x, "full-design"), x.testCases.map((tc) => ({ ...tc, seed })), m), `${m} requests, seed ${seed}`).toEqual([]);
  }, 60_000);
});

describe("notifications' weaker designs, scaled up", () => {
  const at = (v: number) => loadScenario(variantId(sliceId("notifications", "sale-email", "mid"), v));
  const graphOf = (x: ReturnType<typeof at>, id: string) => x.referenceSolutions.find((r) => r.id === id)!.graph;

  // No budget to stop them, and shards enough to take the burst: the caller still waits for the
  // database, so whatever arrives while it is down is refused.
  it.each([1, 2, 3])("refuse work while the log is down, however many servers and shards they have (variant %i)", (v) => {
    const x = at(v);
    const outage = x.testCases.filter((tc) => tc.id === "log-down").map((tc) => ({ ...tc, invariants: tc.invariants.filter((i) => i.kind !== "monthly_cost_below") }));
    expect(outage).toHaveLength(1);
    for (const weak of ["inline", "sharded"]) for (const instances of [8, 12, 16]) for (const shards of [1, 2, 4, 8]) for (const replicas of [1, 3])
      for (const seed of [1, 2, 3]) expect(failed(set(set(graphOf(x, weak), "app", { instances }), "db", { shards, replicas }), outage.map((tc) => ({ ...tc, seed }))), `${weak}: ${instances} servers, ${shards} shards, ${replicas} replicas, seed ${seed}`).toContain("errors");
  }, 120_000);

  it.each([1, 2, 3])("while the full design holds every case on every seed (variant %i)", (v) => {
    const x = at(v);
    for (const m of [4000, 5000, 50_000]) for (const seed of [1, 2, 3]) expect(failed(graphOf(x, "full-design"), x.testCases.map((tc) => ({ ...tc, seed })), m), `${m} requests, seed ${seed}`).toEqual([]);
  }, 60_000);

  // One queue, one pool of senders and no gateway or fast lists: five boxes, with settings kept direct.
  const five = (g: DesignGraph) => joined(["optouts", "seen"].reduce(dropped, merged(merged(g, "fast", "bulk"), "urgent", "sender")), "gateway");
  it.each([1, 2, 3])("one queue for everything keeps login codes waiting, however much is bought (variant %i)", (v) => {
    const x = at(v);
    const unpriced = x.testCases.map((tc) => ({ ...tc, invariants: tc.invariants.filter((i) => i.kind !== "monthly_cost_below") }));
    for (const shards of [1, 2, 4, 6]) for (const instances of [1, 2, 4, 6]) for (const type of ["worker", "app_server"] as const) for (const seed of [1, 2, 3]) {
      const drawn = set(set(set(five(graphOf(x, "full-design")), "log", { shards }), "sender", { instances }), "bulk", { partitions: 6, consumers: 200 });
      const g = { ...drawn, nodes: drawn.nodes.map((n) => (n.id === "sender" ? { ...n, type } : n)) };
      expect(failed(g, unpriced.map((tc) => ({ ...tc, seed }))), `${shards} shards, ${instances} ${type} senders, seed ${seed}`).toContain("urgent_lag");
    }
  }, 120_000);
  it.each([1, 2, 3])("senders may read opt-outs from Preferences, and not checking them wins nothing (variant %i)", (v) => {
    const x = at(v);
    const full = graphOf(x, "full-design");
    const cost = (g: DesignGraph) => simulate(g, x.testCases[0], { maxRequests: 5000 }).monthlyCostUsd;
    const read = merged(full, "optouts", "prefs");
    for (const m of [5000, 50_000]) for (const seed of [1, 2, 3]) expect(failed(read, x.testCases.map((tc) => ({ ...tc, seed })), m)).toEqual([]);
    expect(cost(dropped(full, "optouts"))).toBeCloseTo(cost(read), 0);
    // Kept in the log itself, the settings still go down with it.
    expect(failed(merged(full, "prefs", "log"), x.testCases)).toContain("errors");
  }, 60_000);
  it("say the same in the facts as in the checks", () => {
    const x = at(1);
    const lag = (id: string) => x.testCases.find((t) => t.id === id)!.invariants.find((i) => i.id === "urgent_lag");
    for (const id of ["sale-email", "senders-down"]) expect(lag(id), id).toMatchObject({ kind: "queue_lag_below", op: "urgent", ms: 5000 });
    expect(lag("log-down")).toBeUndefined(); // nothing is recorded while the log is down
    const fact = (id: string) => loadHidden(sliceId("notifications", "sale-email", "mid")).facts.find((f) => f.id === id)!;
    for (const said of [fact("f_late").answer, fact("f_late").assume!]) expect(said).toMatch(/5 seconds/);
    expect(x.testCases.find((t) => t.id === "log-down")!.label).toMatch(/notification log/);
  });
});
