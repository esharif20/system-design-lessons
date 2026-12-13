// The replay beside the model, on the reference designs people see. Owner feedback on the URL shortener:
// a counter called a cache with 0% hits, a healthy queue called "19,094 behind", a store at 41% busy
// that the model has at 11%.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ScenarioPublic, type DesignGraph, type TestCase } from "@/src/contracts";
import { withWork } from "@/src/scenario/work";
import { analyse, simulate } from "@/src/sim";
import { runForReal, type DesignRun } from "./run";
import { storyOf } from "./story";

const read = (file: string) => ScenarioPublic.parse(JSON.parse(readFileSync(file, "utf8")));
const SLICES = readdirSync("content/slices").flatMap((p) => readdirSync(`content/slices/${p}`).map((s) => `content/slices/${p}/${s}/scenario.json`));
function top(file: string): { id: string; graph: DesignGraph; tc: TestCase } {
  const s = read(file);
  const ref = [...s.referenceSolutions].sort((a, b) => b.rank - a.rank)[0].graph;
  return { id: file.split("/")[3], graph: withWork(ref, { work: s.work, cases: s.testCases, start: ref }), tc: s.testCases[0] };
}
const opts = { requests: 40_000, simMaxRequests: 20_000 };
const names = (g: DesignGraph) => (id: string) => g.nodes.find((n) => n.id === id)?.label ?? id;
const file = "content/slices/url-shortener/redirect-storm/scenario.json";
const url = top(file);
const run = runForReal(url.graph, url.tc, 1, opts);
const of = (r: DesignRun, id: string) => r.nodes.find((n) => n.id === id)!;
const story = (r: DesignRun, g: DesignGraph) => storyOf(r, g, names(g));
const row = (r: DesignRun, g: DesignGraph, id: string) => story(r, g).rows.find((f) => f.id === id)!;
const text = (r: DesignRun, g: DesignGraph, id: string) => row(r, g, id).cells.map((c) => c.text);

describe("the URL shortener's reference", () => {
  it("counts what the Code counter takes, and gives it no hit rate", () => {
    expect(of(run, "codes").cache).toBeUndefined();
    expect(of(run, "codes").counter).toBe("writes");
    expect(row(run, url.graph, "codes").line).toMatch(/^400 writes a second, <?\d+% of what it can serve\.$/);
    expect(run.notes.join()).not.toContain("Code counter");
  });

  it("answers the share of reads the problem states, on keys picked to give it", () => {
    expect(of(run, "cache").cache!.modelHitRate).toBe(0.9);
    expect(Math.abs(of(run, "cache").cache!.hitRate - 0.9)).toBeLessThan(0.02);
    expect(run.notes).toContainEqual(expect.stringMatching(/^Hot links: the problem doesn't say how its keys are read/));
  });

  it("says a cache too small for its keys falls short, and where its misses go", () => {
    const g = { ...url.graph, nodes: url.graph.nodes.map((n) => (n.id === "cache" ? { ...n, params: { ...n.params, capacityKeys: 10_000 } } : n)) };
    const small = story(runForReal(g, url.tc, 1, { ...opts, traffic: { keyspace: 100_000, skew: 1 } }), g);
    const blamed = small.rows.filter((f) => f.line.includes("as many reads reach"));
    expect(blamed.map((f) => f.id)).toEqual(["cache"]);
    expect(blamed[0].line).toMatch(/, so 2\.\d× as many reads reach Links\.$/);
  });

  it("keeps up with the clicks, as the model says, and falls behind with too few partitions", () => {
    expect(of(run, "queue").queue).toMatchObject({ partitions: 4, boxes: 4, inHand: 32, growing: false });
    expect(row(run, url.graph, "queue").line).toMatch(/^3,600 messages arrive a second, and 5,\d+ could be finished\.$/);
    for (const partitions of [1, 2, 3, 4]) {
      const g = { ...url.graph, nodes: url.graph.nodes.map((n) => (n.id === "queue" ? { ...n, params: { ...n.params, partitions } } : n)) };
      const q = of(runForReal(g, url.tc, 1, opts), "queue").queue!;
      const model = simulate(g, url.tc, { seed: 1, maxRequests: 40_000 });
      expect(q.growing, `${partitions} partitions`).toBe(model.queueLagMs!.p99Ms > 2000);
      // The backlog is in real messages: what arrives less what is finished, for the whole test.
      const { rate, drain } = q.phases[0];
      if (q.growing) expect(q.finalLag / (url.tc.load.durationS * (rate - drain))).toBeCloseTo(1, 1);
      else expect(q.finalLag).toBeLessThan(rate / 4);
    }
  });

  it("judges each store by its own reads and writes", () => {
    const clicks = run.model.nodes.find((n) => n.id === "clicks")!;
    expect(of(run, "clicks").phases[0].busy).toBeCloseTo(clicks.utilisation, 1);
    expect(of(run, "clicks").phases[0].busy).toBeLessThan(0.15);
  });

  it("gives one verdict, lists only the boxes worth a look, and says nothing twice", () => {
    const s = story(run, url.graph);
    expect(s).toMatchObject({ head: "Holds", tone: "ok", text: "Closest to full: Redirect service, 83%.", columns: ["Model assumed", "Replay measured"], idle: [] });
    expect(s.rows.filter((r) => r.notable).map((r) => r.id)).toEqual(["app"]);
    for (const r of s.rows) expect(`${r.line} ${r.cells.map((c) => c.text).join()}`).not.toMatch(/\b0 (reads|writes)|0\.0|evictions|([\d,]+) \/ \2/);
    expect(row(run, url.graph, "app").line).toMatch(/about 6,\d+ on each of 6\.$/);
  });

  it("plays the store going down and coming back: the queue keeps the clicks", () => {
    const tc = read(file).testCases.find((t) => t.failures.length)!;
    const r = runForReal(url.graph, tc, 1, opts);
    const s = story(r, url.graph);
    expect(s).toMatchObject({ head: "Holds", event: { title: "Down from 25 s to 45 s: Click store.", from: 25, to: 45 }, columns: ["Before", "During", "After"] });
    expect(s.text).toMatch(/Nothing fails\. In Click queue, up to 7\d,\d{3} messages wait\. 4\d,\d{3} still do when the test ends, about 2\d s more work\./);
    expect(text(r, url.graph, "clicks")).toEqual(["11% busy", "down", "17% busy"]);
    expect(text(r, url.graph, "queue")[1]).toMatch(/^7\d,\d{3} waiting$/);
  });

  it("sends every read past a killed cache, and holds a slow worker's store to what gets through", () => {
    const kill = runForReal(url.graph, url.tc, 1, { ...opts, fault: { kind: "kill", nodeId: "cache" } });
    expect(text(kill, url.graph, "cache")).toEqual([expect.stringMatching(/% hits$/), "down"]);
    expect(row(kill, url.graph, "cache").line).toBe("Its reads go to Links instead.");
    expect(story(kill, url.graph)).toMatchObject({ head: "Doesn't hold", text: expect.stringContaining("Links: 36,400 requests a second arrive") });
    const slow = runForReal(url.graph, url.tc, 1, { ...opts, fault: { kind: "slow", nodeId: "counter", factor: 5 } });
    const through = of(slow, "clicks").phases[1].arrived.writes;
    expect(through).toBeCloseTo(of(slow, "queue").queue!.phases[1].drain, 0);
    expect(through).toBeLessThan(1_100);
  });

  it("names the operations nothing serves", () => {
    const edges = url.graph.edges.filter((e) => !e.ops?.includes("create"));
    const g = { ...url.graph, edges };
    const s = story(runForReal(g, url.tc, 1, opts), g);
    expect(s).toMatchObject({ head: "Doesn't hold", text: "Nothing on the board serves Create, so every one of those requests fails." });
    expect(s.idle).toContain("Code counter");
  });
});

describe("every slice's reference", () => {
  // Against the steady model at the same load. A box behind a queue that is falling behind gets what the
  // queue can hand it, where the steady model sends it everything.
  it.each(SLICES)("agrees with the model on how busy each box is and which queues keep up: %s", (file) => {
    const { graph, tc } = top(file);
    const r = runForReal(graph, tc, 1, opts);
    const model = analyse(graph, tc);
    const behind = r.nodes.some((n) => n.queue?.growing);
    let held = 0;
    for (const n of r.nodes) {
      const m = model.nodes.find((x) => x.id === n.id);
      if (!m) continue;
      const name = names(graph)(n.id);
      if (n.queue) expect(n.queue.growing, name).toBe(m.utilisation > 1);
      else if (n.phases[0].busy !== undefined && !behind) {
        held++;
        expect(Math.abs(n.phases[0].busy - m.utilisation), `${name}: ${n.phases[0].busy} against ${m.utilisation}`).toBeLessThan(0.06);
      }
    }
    if (!behind) expect(held).toBeGreaterThan(1);
  });

  // The simulator, window by window, in the stretches the replay compares: the same requests fail.
  it.each(SLICES)("loses the requests the simulator loses, before, during and after each event: %s", (file) => {
    const { graph } = top(file);
    const events = read(file).testCases.filter((t) => t.failures.length || t.schedule?.length || t.load.burst);
    for (const tc of events) {
      const r = runForReal(graph, tc, 1, opts);
      const sim = simulate(graph, tc, { seed: 1, maxRequests: 50_000, series: true }).series!;
      for (const p of Object.values(r.moments)) {
        const phase = r.phases[p];
        const windows = sim.windows.filter((w) => w.atS >= phase.from && w.atS + sim.windowS <= phase.to);
        for (const o of tc.load.operations) {
          const seen = windows.reduce((t, w) => t + w.ops[o.name].count, 0);
          if (seen < 30) continue; // too few to compare a share
          const lost = windows.reduce((t, w) => t + w.ops[o.name].errorRate * w.ops[o.name].count, 0) / seen;
          const mine = phase.outcome.failed[o.name] + phase.outcome.refused[o.name];
          expect(Math.abs(mine - lost), `${tc.label}, ${phase.from} s: ${o.name} ${mine} against ${lost}`).toBeLessThan(0.06);
        }
      }
    }
  });

  // stadium-requests: the crowd asks within ten seconds and may wait a minute, so a backlog at the end is
  // the design working. The replay called it falling behind while every check passed.
  it.each(SLICES)("never says a design that passes every check of a test doesn't hold: %s", (file) => {
    const { graph } = top(file);
    for (const tc of read(file).testCases) {
      const r = runForReal(graph, tc, 1, opts);
      const passes = r.model.invariants.every((i) => i.pass);
      const s = story(r, graph);
      if (passes) expect(s.head, `${tc.label}: ${s.text}`).not.toBe("Doesn't hold");
    }
  });

  it("takes in the stadium's surge, and says how long the wait is against what is allowed", () => {
    const { graph, tc } = top("content/slices/ride-hailing/stadium-requests/scenario.json");
    const s = story(runForReal(graph, tc, 1, opts), graph);
    expect(s).toMatchObject({ head: "Holds", text: expect.stringMatching(/In Ride requests, 4\d,\d{3} messages are waiting when the test ends: about 1\d s of work once no more arrive, and this test allows a wait of 60 s\./) });
    const strict = { ...tc, invariants: tc.invariants.map((i) => (i.kind === "queue_lag_below" ? { ...i, ms: 2000 } : i)) };
    expect(story(runForReal(graph, strict, 1, opts), graph)).toMatchObject({ head: "Doesn't hold", text: expect.stringContaining("falls further and further behind. This test allows a wait of 2 s.") });
  });
});
