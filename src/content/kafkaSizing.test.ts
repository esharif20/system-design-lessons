// How many partitions a reference's Kafka queue has, on every size a learner can be given: enough for
// its load and for each worker that reads it, since a partition is read by one worker of a group at a
// time, and no more than that with 30% room. A partition takes about 10,000 messages a second.
import { describe, expect, it } from "vitest";
import { getProfile } from "@/src/sim/catalogue";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { loadHidden } from "@/src/content/hidden";
import { listSlices } from "@/src/content/slices";
import { variantId, variantInfo } from "@/src/scenario/variants";
import { opRate } from "@/src/slices/patch";

const { writeMs, defaults } = getProfile("queue", "kafka");
const TAKES = (defaults.concurrency / writeMs.typical) * 1000;

// The most of one operation that any moment of a case brings: steady, scheduled or in a burst.
const peak = (tc: TestCase, op: string) => {
  const own = (tc.schedule ?? []).filter((g) => g.op === op).flatMap((g) => [g.rps, g.toRps ?? 0]);
  return Math.max(opRate(tc, op), ...own) * (tc.load.burst?.multiplier ?? 1);
};
const kafka = (g: DesignGraph) => g.nodes.filter((n) => n.type === "queue" && n.profile === "kafka");
const ids = listSlices().flatMap((s) => {
  const base = `${s.id}.mid`;
  return Array.from({ length: variantInfo(base)?.count ?? 1 }, (_, i) => variantId(base, i + 1));
}).filter((id) => loadScenario(id).referenceSolutions.some((r) => kafka(r.graph).length > 0));

describe("partitions", () => {
  it("are checked on every problem that has a Kafka queue", () => expect(new Set(ids.map((id) => id.split("@")[0])).size).toBe(10));
  it.each(ids)("fit the load and the workers in %s", (id) => {
    const s = loadScenario(id);
    for (const r of s.referenceSolutions) for (const q of kafka(r.graph)) {
      const ops = [...new Set(r.graph.edges.filter((e) => e.to === q.id).flatMap((e) => e.ops ?? []))];
      expect(ops, `${r.id} ${q.id}`).not.toEqual([]);
      const load = Math.max(...s.testCases.map((tc) => ops.reduce((t, op) => t + peak(tc, op), 0)));
      const workers = Math.max(...r.graph.edges.filter((e) => e.from === q.id).map((e) => Number(r.graph.nodes.find((n) => n.id === e.to)!.params.instances ?? 1)));
      const has = Number(q.params.partitions);
      expect(has * TAKES, `${r.id} ${q.id}: ${load} a second`).toBeGreaterThanOrEqual(load);
      expect(has, `${r.id} ${q.id}: ${workers} workers`).toBeGreaterThanOrEqual(workers);
      expect(has, `${r.id} ${q.id}: no more than it needs`).toBeLessThanOrEqual(Math.max(workers, Math.ceil((load * 1.3) / TAKES)));
    }
  });
});

// The sums in the marking guides, worked out again from the load of each size.
describe("the sum beside a number in the bar", () => {
  const words = (n: number) => n.toLocaleString("en-GB");
  const at = (p: string, v: number) => ({ s: loadScenario(variantId(`slice.${p}.mid`, v)), guide: (r: string) => loadHidden(variantId(`slice.${p}.mid`, v)).rubric.find((x) => x.id === r)!.guide });
  it.each([1, 2, 3])("notifications: how long the sale's backlog takes to clear (size %i)", (v) => {
    const { s, guide } = at("notifications.sale-email", v);
    const sale = s.testCases[0].schedule![0];
    const left = (sale.rps - 4000) * sale.durationS;
    for (const said of [words(sale.rps), words(left), `${Math.round(left / 4000)} seconds to clear`]) expect(guide("r_lag")).toContain(said);
  });
  it.each([1, 2, 3])("metrics: what one Postgres never catches up with, and how soon the store does (size %i)", (v) => {
    const { s, guide } = at("metrics-monitoring.flush-burst", v);
    const base = Math.round(opRate(s.testCases[1], "ingest"));
    const spare = 32_000 * Number(s.referenceSolutions.find((r) => r.id === "full-design")!.graph.nodes.find((n) => n.id === "db")!.params.shards) - base;
    for (const said of [words(s.testCases[0].schedule![0].rps - 4000), words(base - 4000), words(base * 20), words(spare), `${Math.round((base * 20) / spare)} seconds`]) expect(guide("r_queue")).toContain(said);
  });
  it.each(Array.from({ length: 9 }, (_, i) => i + 1))("ride-hailing: how long the crowd's backlog takes to clear (size %i)", (v) => {
    const { s, guide } = at("ride-hailing.stadium-requests", v);
    const asks = Math.round(opRate(s.testCases[0], "request_ride") / 100) * 100;
    expect(guide("r_queue")).toContain(`${words(asks)} requests arrive`);
    expect(guide("r_queue")).toMatch(/takes about \d+ seconds to clear/);
  });
});
