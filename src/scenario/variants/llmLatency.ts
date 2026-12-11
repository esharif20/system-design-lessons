// LLM latency budget (ch. 1): the peak question rate and the p99 target vary. The average rate is a
// quarter of the peak, as authored, so the in-flight and calls-per-day bands follow the peak.
import type { VariantSpec } from "./core";
import { scaleBand, swap } from "./core";

export const llmLatency: VariantSpec = {
  knobs: [
    { id: "peak", label: "Questions a second at the peak", values: [{ value: 20, label: "20" }, { value: 12, label: "12" }, { value: 30, label: "30" }] },
    { id: "p99", label: "p99 target", values: [{ value: 8, label: "8 s" }, { value: 6, label: "6 s" }, { value: 7, label: "7 s" }] },
  ],
  pub(s, k, d) {
    s.contextMd = swap(s.contextMd, `About ${d.peak} questions a second arrive at the busiest time, and about ${d.peak / 4} a second`, `About ${k.peak} questions a second arrive at the busiest time, and about ${k.peak / 4} a second`);
    const ms = (m: number) => Math.round((m * k.p99) / d.p99 / 100) * 100;
    s.testCases = s.testCases.map((tc) => ({
      ...tc,
      label: tc.label.startsWith(`${d.peak} questions`) ? swap(tc.label, `${d.peak} questions`, `${k.peak} questions`) : tc.label,
      load: { ...tc.load, rps: k.peak },
      invariants: tc.invariants.map((i) => (i.kind === "p99_below" ? { ...i, ms: ms(i.ms) } : i)),
    }));
    return s;
  },
  hidden(h, k, d) {
    const f = h.facts.find((x) => x.answer.includes(`p99 under ${d.p99} seconds`))!;
    f.answer = swap(f.answer, `p99 under ${d.p99} seconds`, `p99 under ${k.p99} seconds`);
    f.assume = swap(f.assume!, `p99 under ${d.p99} seconds`, `p99 under ${k.p99} seconds`);
    h.estimateBands = h.estimateBands.map((b) => (b.id === "in_flight" || b.id === "calls_per_day" ? scaleBand(b, k.peak / d.peak) : b));
    h.followUps = h.followUps.map((u) => (u.trigger.kind === "p99" ? { ...u, trigger: { ...u.trigger, above: (u.trigger.above * k.p99) / d.p99 } } : u));
    return h;
  },
};
