import { describe, expect, it } from "vitest";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { analyse } from "@/src/sim";
import { simulate } from "@/src/sim/des";
import { oneBreak } from "./oneBreak";
import { applyPatch, scaleLoad } from "./patch";
import { BREAK, breakingPoint, breaksAt, duel, flipPoint, loadPoints, points, steadyJudge, winner, type SweepPoint, sharedBottleneck } from "./sweep";

const s = loadScenario("slice.video-streaming.play-position.mid");
const ref = (id: string) => s.referenceSolutions.find((r) => r.id === id)!.graph;
const pair = s.pairs.find((p) => p.id === "log-or-direct")!;
let runs = 0;
let models = 0;
const run = {
  simulate: async (g: DesignGraph, tc: TestCase, maxRequests: number) => (runs++, simulate(g, tc, { maxRequests })),
  analyse: async (g: DesignGraph, tc: TestCase) => (models++, analyse(g, tc)),
};

describe("winner", () => {
  it("is more checks met, then the cheaper, with a near tie", () => {
    const x = (met: number, costUsd: number) => ({ met, total: 3, costUsd, p99Ms: 1 });
    expect(winner(x(3, 900), x(2, 100))).toBe("a");
    expect(winner(x(3, 900), x(3, 100))).toBe("b");
    expect(winner(x(3, 100), x(3, 101))).toBe("tie");
    expect(winner(x(1, 100), x(1, 900))).toBe("tie"); // both fail: price does not decide
  });
});

describe("flip point", () => {
  const p = (x: number, w: "a" | "b" | "tie"): SweepPoint => ({ x, winner: w, a: { met: 0, total: 0, costUsd: 0, p99Ms: 0 }, b: { met: 0, total: 0, costUsd: 0, p99Ms: 0 } });
  it("is the last point before B wins for good, refined at the midpoint (B there: the lower end; A there: the midpoint)", async () => {
    expect(await flipPoint([p(1, "a"), p(2, "a"), p(3, "b"), p(4, "b")], async () => "b")).toEqual({ winner: "b", above: 2 });
    expect(await flipPoint([p(1, "a"), p(2, "a"), p(3, "b"), p(4, "b")], async () => "a")).toEqual({ winner: "b", above: 2.5 });
    expect(await flipPoint([p(1, "a"), p(2, "a")], async () => "a")).toBeNull();
    expect(await flipPoint([p(1, "b"), p(2, "b")], async () => "b")).toBeNull();
  });
  it("spaces points evenly at two significant figures", () => expect(points(1000, 25000, 4)).toEqual([1000, 9000, 17000, 25000]));
});

describe("A against B on the learner's board", () => {
  it("one database: B is ahead or level by day on the same seeds, and the pair has no sweep", async () => {
    runs = 0;
    models = 0;
    const { patched, duel: d } = await duel(ref("one-database"), pair, s.testCases, run);
    expect(patched.ok).toBe(true);
    // The queue makes saves quick, but the one database behind it is still full, so its backlog grows past the
    // lag limit. At nine that costs B as many checks as slow saves cost A. At night few saves come at all.
    const by: Record<string, unknown> = { "nine-pm": "tie", "upload-rush": expect.any(String) };
    expect(d!.cases.map((c) => c.winner)).toEqual(s.testCases.map((t) => by[t.id] ?? "b"));
    if (!patched.ok) return;
    const nine = simulate(patched.graph, s.testCases.find((t) => t.id === "nine-pm")!, { maxRequests: 5000 });
    expect(nine.invariants.filter((i) => !i.pass).map((i) => i.id)).toEqual(["lag"]);
    expect(d!.sweep).toBeUndefined();
    expect(runs).toBe(s.testCases.length * 2); // event-simulator runs: A and B on each case
    expect(models).toBe(0);
  }, 60_000);
  it("ticketing's waiting room costs one steady-state run per point, and the midpoint", async () => {
    const t = loadScenario("slice.ticketing.event-page.mid");
    const room = t.pairs.find((p) => p.id === "waiting-room")!;
    runs = 0;
    models = 0;
    const { duel: d } = await duel(t.referenceSolutions.find((r) => r.id === "cached")!.graph, room, t.testCases, run);
    expect(d!.sweep!.flip).not.toBeNull();
    expect(runs).toBe(t.testCases.length * 2);
    expect(models).toBe(room.sweep!.steps * 2 + 2);
  }, 60_000);
});

it("names the box that is over capacity under both sides when neither holds", () => {
  const s = (met: number, over: Record<string, number>) => ({ met, total: 2, costUsd: 1, p99Ms: 1, over });
  const face = (a: ReturnType<typeof s>, b: ReturnType<typeof s>) => ({ caseId: "c", label: "c", a, b, winner: "tie" as const });
  expect(sharedBottleneck([face(s(0, { app: 135, db: 3 }), s(0, { app: 135 }))])).toEqual({ nodeId: "app", utilisation: 135 });
  expect(sharedBottleneck([face(s(2, { app: 135 }), s(2, { app: 135 }))])).toBeNull();
});

describe("breaking point", () => {
  const u = loadScenario("slice.url-shortener.redirect-storm.mid");
  const cached = u.referenceSolutions.find((r) => r.id === "full-design")!.graph;
  const at = (seed: number) => breakingPoint(cached, u.testCases.map((tc) => ({ ...tc, seed })), run.simulate);
  it("finds the URL shortener's within one step across seeds 1 to 3, with the link service first", async () => {
    const found = [await at(1), await at(2), await at(3)];
    const xs = found.map((b) => b.at!);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(BREAK.step + 1e-9);
    for (const b of found) {
      expect(b.point.hottest!.nodeId).toBe("app");
      expect(b.point.failed).not.toBeNull();
      // Every run below the break held, every run from it on failed.
      for (const p of b.points) expect(p.failed !== null).toBe(p.x >= b.at!);
    }
    expect(await at(1)).toEqual(found[0]); // the same seed gives the same answer
    expect(found[0].limit).toEqual({ op: "redirect", ms: 20 });
  }, 60_000);
  it("does not blame a queue for a slow redirect: its backlog is blamed only where a check looks at lag", async () => {
    const q = applyPatch(cached, [{ op: "add", nodeType: "queue", between: ["app_server", "database"], ops: ["create"], profile: "kafka", params: {} }], u.testCases);
    if (!q.ok) throw new Error(q.why);
    const roomy = { ...q.graph, nodes: q.graph.nodes.map((n) => (n.id === "b_worker" ? { ...n, params: { instances: 70 } } : n)) }; // so only the queue can fall behind
    const unlagged = u.testCases.map((tc) => ({ ...tc, invariants: tc.invariants.filter((i) => i.kind !== "queue_lag_below" && i.kind !== "monthly_cost_below") })); // only speed and errors can fail
    // With enough consumers it drains. One that never drains is a break of its own (GH-113, below).
    const drained = { ...roomy, nodes: roomy.nodes.map((n) => (n.id === "b_queue" ? { ...n, params: { ...n.params, partitions: 32, consumers: 32 } } : n)) };
    const b = await breakingPoint(drained, unlagged, run.simulate);
    expect(b.point.hottest!.nodeId).toBe("app");
    const lagged = u.testCases.map((tc) => ({ ...tc, invariants: [{ id: "lag", kind: "queue_lag_below" as const, ms: 1 }] }));
    expect((await breakingPoint(roomy, lagged, run.simulate)).point.hottest!.nodeId).toBe("b_queue");
  }, 60_000);
  it("says so when every check holds to the top, and when the design fails at its own load", async () => {
    const easy = u.testCases.map((tc) => ({ ...tc, load: { ...tc.load, rps: tc.load.rps / 100 } }));
    const held = await breakingPoint(cached, easy, run.simulate);
    expect(held.at).toBeNull();
    expect(held.point.x).toBe(BREAK.to);
    expect((await breakingPoint(u.referenceSolutions.find((r) => r.id === "every-read")!.graph, u.testCases, run.simulate)).at).toBe(1);
  }, 60_000);
});

describe("breaking point past the short run (GH-113)", () => {
  // The steady peak, with no check on lag.
  const unjudged = (x: typeof s) => x.testCases.filter((tc) => tc.id === "evening-peak").map((tc) => ({ ...tc, invariants: tc.invariants.filter((i) => i.kind !== "queue_lag_below") }));
  it("breaks where a queue stops draining, though no check judges its lag", async () => {
    const x = loadScenario("slice.video-streaming.play-position.mid");
    const ref = x.referenceSolutions.find((r) => r.id === "cache-and-log")!.graph;
    const graph = { ...ref, nodes: ref.nodes.map((n) => (n.id === "queue" ? { ...n, params: { ...n.params, consumers: 32 } } : n)) };
    const b = await breakingPoint(graph, unjudged(x), run);
    // 93% busy at the load it was sized for, so it falls behind just above that.
    expect(b.at).toBe(1.1);
    expect(b.point).toMatchObject({ failed: { busy: { nodeId: "queue" } }, hottest: { nodeId: "queue" } });
    for (const p of b.points) expect(p.failed !== null).toBe(p.x >= b.at!);
  }, 60_000);
  it("breaks where a worker behind the queue is full, though the queue has consumers to spare", async () => {
    const x = loadScenario("slice.video-streaming.play-position.mid");
    const ref = x.referenceSolutions.find((r) => r.id === "cache-and-log")!.graph;
    const graph = { ...ref, nodes: ref.nodes.map((n) => (n.id === "queue" ? { ...n, params: { ...n.params, consumers: 500 } } : n.id === "app" ? { ...n, params: { ...n.params, instances: 20 } } : n)) };
    const b = await breakingPoint(graph, unjudged(x), run);
    expect(b.at).toBeLessThan(4); // the service is full at x4
    expect(b.point).toMatchObject({ failed: { busy: { nodeId: "worker" } }, hottest: { nodeId: "worker" } });
  }, 60_000);
  it("marks a break on the full load's backlog as that", async () => {
    const x = loadScenario("slice.ride-hailing.stadium-requests.mid");
    // With room in front: as drawn, the gateway fills in the same step, when everyone taps again.
    const full = x.referenceSolutions.find((r) => r.id === "full-design")!.graph;
    const graph = { ...full, nodes: full.nodes.map((n) => (["gw", "app", "loc"].includes(n.id) ? { ...n, params: { ...n.params, instances: 32 } } : n)) } as DesignGraph;
    const { pointAt } = loadPoints(graph, x.testCases, run);
    const point = await pointAt((await breaksAt(pointAt))!); // no chart: these runs are long
    expect(point.failed).toMatchObject({ label: "Queue lag p99 under 60000 ms", backlog: true });
  }, 60_000);
  it.each([["ticketing.event-page", "full-design"], ["ride-hailing.stadium-requests", "full-design"], ["video-streaming.play-position", "cache-and-log"]])("is within one step on seeds 1 to 3: %s", async (id, refId) => {
    const x = loadScenario(`slice.${id}.mid`);
    const graph = x.referenceSolutions.find((r) => r.id === refId)!.graph;
    const b = await oneBreak(graph, x.testCases, run);
    expect(b.strays).toEqual([]);
    expect(b.at).toBeGreaterThan(1);
    expect(b.point.hottest!.utilisation).toBeGreaterThanOrEqual(1);
  }, 60_000);
});

// A short run squeezes a burst into a few milliseconds, so the event run can miss what it does. The
// steady judge follows the load through its bursts and schedule and adds up the wait at each box.
describe("a burst the short run is too short to show", () => {
  const t = loadScenario("slice.ticketing.event-page.mid@2");
  const full = t.referenceSolutions.find((r) => r.id === "full-design")!.graph;
  const [wave] = t.testCases.filter((tc) => tc.id === "second-wave");
  const judge = (tc: TestCase) => steadyJudge(full, async (g, x) => analyse(g, x))(tc);
  const burst = (over: object): TestCase => ({ ...wave, load: { ...wave.load, burst: { ...wave.load.burst!, ...over } } });
  it("breaks ticketing at the same load on every seed", async () => {
    expect((await oneBreak(full, t.testCases, run)).strays).toEqual([]);
  }, 60_000);
  it("names the box a burst fills, in a burst or a schedule alike", async () => {
    expect(await judge(wave)).toBeNull();
    expect(await judge(burst({ multiplier: 5 }))).toMatchObject({ caseLabel: wave.label, busy: { nodeId: "app" } });
    const { burst: _b, ...load } = wave.load;
    void _b;
    const scheduled: TestCase = { ...wave, load, schedule: [{ atS: 25, durationS: 10, rps: 5 * load.rps }] };
    expect(await judge(scheduled)).toMatchObject({ busy: { nodeId: "app" } });
  });
  it("lets a box run over its limit for a moment, while the wait stays inside every check", async () => {
    // 175% busy builds up 0.75 s of waiting each second: 150 ms in a fifth of a second, 7.5 s in ten.
    expect(await judge(burst({ multiplier: 5, durationS: 0.2 }))).toBeNull();
    expect(await judge(burst({ multiplier: 5, durationS: 10 }))).not.toBeNull();
  });
});

// Two queues in front of one full log: the steady judge has to say which of them really falls behind.
describe("queues that share a full box", () => {
  const n = loadScenario("slice.notifications.sale-email.mid");
  const full = n.referenceSolutions.find((r) => r.id === "full-design")!.graph;
  const [sale] = n.testCases;
  const tight = (op: string): TestCase => ({ ...sale, invariants: [{ id: "lag", kind: "queue_lag_below", op, ms: 5000 }] });
  const judge = (g: DesignGraph, tc: TestCase) => steadyJudge(g, async (d, x) => analyse(d, x))(tc);
  const urgentAt = (x: number): TestCase => ({ ...tight("urgent"), load: { ...sale.load, rps: 200 * x } });
  it("holds the queue that needs less than its share, and blames the one that needs more", async () => {
    expect(await judge(full, tight("urgent"))).toBeNull();
    expect(await judge(full, tight("send"))).toMatchObject({ label: "Send: queue lag p99 under 5000 ms", backlog: true });
    // 100 times the codes is 3,000 a second, and 4 consumers of 28 get far less than that of a full log.
    expect(await judge(full, urgentAt(100))).not.toBeNull();
  });
  it("agrees with the event run on both", () => {
    const lag = (tc: TestCase) => simulate(full, tc, { maxRequests: 50_000 }).invariants[0].pass;
    expect([lag(tight("urgent")), lag(tight("send"))]).toEqual([true, false]);
  });
});

// The part a break is blamed on is one the failing operation waits for, read at the rate that broke it.
describe("which part a failed check blames", () => {
  const best = (id: string) => {
    const x = loadScenario(id);
    return { cases: x.testCases, graph: x.referenceSolutions.at(-1)!.graph };
  };
  const named = (g: DesignGraph, id?: string) => g.nodes.find((n) => n.id === id)?.label;
  it.each([1, 2, 3])("blames the queue a slow send waits for, not the log behind it: notifications %i", async (v) => {
    const { graph, cases } = best(`slice.notifications.sale-email.mid@${v}`);
    const b = await breakingPoint(graph, cases, run);
    expect(b.point.failed!.label).toMatch(/^Send: p99/);
    expect(named(graph, b.point.hottest!.nodeId)).toBe("Send queue");
    expect(b.point.hottest!.utilisation).toBeGreaterThan(0.9); // in the burst, not over the whole run
    // And it is the cause: room in that queue mends the check, and a bigger log does not.
    const at = (id: string, params: Record<string, number>) => simulate({ ...graph, nodes: graph.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, ...params } } : n)) } as DesignGraph, scaleLoad(cases[0], b.at!), { maxRequests: 5000 }).invariants.find((i) => i.id === "send_p99")!.pass;
    const { partitions } = graph.nodes.find((n) => n.id === "bulk")!.params as { partitions: number };
    expect([at("bulk", { partitions: partitions * 2 }), at("log", { shards: 4 })]).toEqual([true, false]);
  }, 60_000);
  it("blames no part when only the bill is over", async () => {
    const { graph, cases } = best("slice.ai-assistant.model-bill.mid");
    const b = await breakingPoint(graph, cases, run);
    expect(b.point.failed!.label).toMatch(/^Costs under/);
    expect(b.point.hottest).toBeNull();
  }, 60_000);
  it("blames a box behind the queue when the failed check is how late the work is", async () => {
    const { graph, cases } = best("slice.notifications.sale-email.mid");
    const late = cases.slice(0, 1).map((tc) => ({ ...tc, invariants: [{ id: "lag", kind: "queue_lag_below" as const, op: "send", ms: 1 }] }));
    const { pointAt } = loadPoints(graph, late, run);
    expect(["Send queue", "Senders", "Notification log", "Opt-out list", "Sent already"]).toContain(named(graph, (await pointAt(1)).hottest?.nodeId));
  }, 60_000);
});
