// The replay beside the model, on the reference designs people see. Owner feedback on the URL shortener:
// a counter called a cache with 0% hits, a healthy queue called "19,094 behind", a store at 41% busy
// that the model has at 11%.
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ScenarioPublic, type DesignGraph, type TestCase } from "@/src/contracts";
import { withWork } from "@/src/scenario/work";
import { analyse, simulate } from "@/src/sim";
import { findings, runForReal, type DesignRun } from "./run";

const SLICES = readdirSync("content/slices").flatMap((p) => readdirSync(`content/slices/${p}`).map((s) => `content/slices/${p}/${s}/scenario.json`));
function top(file: string): { id: string; graph: DesignGraph; tc: TestCase } {
  const s = ScenarioPublic.parse(JSON.parse(readFileSync(file, "utf8")));
  const ref = [...s.referenceSolutions].sort((a, b) => b.rank - a.rank)[0].graph;
  return { id: file.split("/")[3], graph: withWork(ref, { work: s.work, cases: s.testCases, start: ref }), tc: s.testCases[0] };
}
const opts = { requests: 40_000, simMaxRequests: 20_000 };
const names = (g: DesignGraph) => (id: string) => g.nodes.find((n) => n.id === id)?.label ?? id;
const url = top("content/slices/url-shortener/redirect-storm/scenario.json");
const run = runForReal(url.graph, url.tc, 1, opts);
const of = (r: DesignRun, id: string) => r.nodes.find((n) => n.id === id)!;
const row = (r: DesignRun, g: DesignGraph, id: string) => findings(r, g, names(g)).find((f) => f.id === id)!;
const share = (n: DesignRun["nodes"][number]) => (n.arrived.reads + n.arrived.writes) / n.capacity!;

describe("the URL shortener's reference", () => {
  it("counts what the Code counter takes, and gives it no hit rate", () => {
    expect(of(run, "codes").cache).toBeUndefined();
    expect(of(run, "codes").counter).toBe("writes");
    expect(row(run, url.graph, "codes").line).toMatch(/^Code counter took \d+ writes a second, <?\d+% of what it can serve\.$/);
    expect(run.notes.join()).not.toContain("Code counter");
  });

  it("answers the share of reads the problem states, on keys picked to give it", () => {
    expect(of(run, "cache").cache!.modelHitRate).toBe(0.9);
    expect(Math.abs(of(run, "cache").cache!.hitRate - 0.9)).toBeLessThan(0.02);
    expect(run.notes).toContainEqual(expect.stringMatching(/^Hot links: the problem doesn't say how its keys are read/));
  });

  it("only blames the box a cache's own misses go to", () => {
    // Known keys and a small cache, so there is a real shortfall to blame on something.
    const g = { ...url.graph, nodes: url.graph.nodes.map((n) => (n.id === "cache" ? { ...n, params: { ...n.params, capacityKeys: 10_000 } } : n)) };
    const small = runForReal(g, url.tc, 1, { ...opts, traffic: { keyspace: 100_000, skew: 1 } });
    const blamed = findings(small, g, names(g)).filter((f) => f.line.includes("misses send"));
    expect(blamed.map((f) => f.id)).toEqual(["cache"]);
    expect(blamed[0].line).toMatch(/Its misses send Links 2\.\d× the reads the model expects\.$/);
  });

  it("keeps up with the clicks, as the model says, and falls behind with too few partitions", () => {
    expect(of(run, "queue").queue).toMatchObject({ partitions: 4, boxes: 4, inHand: 32, growing: false });
    expect(row(run, url.graph, "queue").line).toMatch(/^Click queue keeps up: 3,\d+ messages arrive a second, and 5,\d+ could be finished\.$/);
    for (const partitions of [1, 2, 3, 4]) {
      const g = { ...url.graph, nodes: url.graph.nodes.map((n) => (n.id === "queue" ? { ...n, params: { ...n.params, partitions } } : n)) };
      const q = of(runForReal(g, url.tc, 1, opts), "queue").queue!;
      const model = simulate(g, url.tc, { seed: 1, maxRequests: 40_000 });
      expect(q.growing, `${partitions} partitions`).toBe(model.queueLagMs!.p99Ms > 2000);
      // The backlog is in real messages: what arrives less what is finished, for 30 seconds.
      if (q.growing) expect(q.finalLag / (30 * (q.rate - q.drain))).toBeCloseTo(1, 1);
      else expect(q.finalLag).toBeLessThan(q.rate / 4);
    }
  });

  it("judges each store by its own reads and writes", () => {
    const clicks = run.model.nodes.find((n) => n.id === "clicks")!;
    expect(share(of(run, "clicks"))).toBeCloseTo(clicks.utilisation, 1);
    expect(share(of(run, "clicks"))).toBeLessThan(0.15);
  });

  it("says nothing twice, lists no zeros and no row of equal numbers", () => {
    const lines = findings(run, url.graph, names(url.graph));
    expect(new Set(lines.map((f) => f.id)).size).toBe(lines.length);
    for (const f of lines) {
      expect(`${f.real} ${f.line}`).not.toMatch(/\b0\.0\b|evictions/);
      expect(f.line).not.toMatch(/([\d,]+) \/ \1/);
    }
    expect(row(run, url.graph, "app").line).toMatch(/about 6,\d+ on each of 6, 8\d% of what it can serve/);
  });
});

describe("every slice's reference", () => {
  // Against the steady model at the same load: capacity, not arrivals, which are a sample.
  it.each(SLICES)("agrees with the model on what each box can take and which queues keep up: %s", (file) => {
    const { graph, tc } = top(file);
    const r = runForReal(graph, tc, 1, opts);
    const model = analyse(graph, tc);
    const cached = r.nodes.some((n) => n.cache);
    let held = 0;
    for (const n of r.nodes) {
      const m = model.nodes.find((x) => x.id === n.id);
      if (!m) continue;
      const name = names(graph)(n.id);
      if (n.queue) expect(n.queue.growing, `${name}: ${n.queue.rate}/s in, ${n.queue.drain}/s out`).toBe(m.utilisation > 1);
      // Behind a cache a store's mix of reads and writes moves with the hit rate, and so does its capacity.
      const mixed = cached && n.arrived.reads > 0 && n.arrived.writes > 0;
      if (!n.capacity || mixed || m.utilisation === 0) continue;
      held++;
      expect(n.capacity / (m.throughputRps / m.utilisation), name).toBeCloseTo(1, 1);
    }
    expect(held).toBeGreaterThan(1);
  });
});
