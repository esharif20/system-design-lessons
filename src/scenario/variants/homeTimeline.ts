// Home timeline (ch. 1): daily users, average followers and the latency target vary. Test-case load,
// estimate bands and the p99 thresholds follow from them; registered accounts, and so the timeline
// cache size, stay as authored.
import type { VariantSpec } from "./core";
import { scaleBand, swap, words } from "./core";

const BASE_RPS = 6000; // the authored peak, which the daily-user knob scales

export const homeTimeline: VariantSpec = {
  knobs: [
    { id: "dau", label: "Daily users", values: [{ value: 10e6, label: "10 million" }, { value: 6e6, label: "6 million" }, { value: 14e6, label: "14 million" }] },
    { id: "followers", label: "Average followers", values: [{ value: 75, label: "75" }, { value: 40, label: "40" }, { value: 150, label: "150" }] },
    { id: "p99", label: "Timeline p99 target", values: [{ value: 150, label: "150 ms" }, { value: 120, label: "120 ms" }, { value: 250, label: "250 ms" }] },
  ],
  pub(s, k, d) {
    const load = k.dau / d.dau;
    const rps = Math.round((BASE_RPS * load) / 100) * 100;
    // Every case's p99 bound moves with the target, so a spike still gets the same extra room.
    const ms = (m: number) => Math.round((m * k.p99) / d.p99 / 10) * 10;
    s.testCases = s.testCases.map((tc) => ({
      ...tc,
      label: tc.label.includes(words(BASE_RPS)) ? swap(tc.label, words(BASE_RPS), words(rps)) : tc.label,
      load: { ...tc.load, rps },
      invariants: tc.invariants.map((i) => (i.kind === "p99_below" ? { ...i, ms: ms(i.ms) } : i)),
    }));
    s.referenceSolutions = s.referenceSolutions.map((r) => ({ ...r, whyMd: r.whyMd.includes(`about ${d.followers} cache writes`) ? swap(r.whyMd, `about ${d.followers} cache writes`, `about ${k.followers} cache writes`) : r.whyMd }));
    return s;
  },
  hidden(h, k, d) {
    const load = k.dau / d.dau;
    const edit = (id: string, from: string, to: string) => {
      const f = h.facts.find((x) => x.id === id)!;
      f.answer = swap(f.answer, from, to);
      if (f.assume) f.assume = swap(f.assume, from, to);
    };
    edit("f_usage", words(d.dau), words(k.dau));
    edit("f_followers", `${d.followers} followers`, `${k.followers} followers`);
    edit("f_latency", `${d.p99} ms`, `${k.p99} ms`);
    h.estimateBands = h.estimateBands.map((b) =>
      b.id === "peak_read_rps" || b.id === "avg_post_rps" ? scaleBand(b, load)
      : b.id === "fanout_write_rps" ? scaleBand(b, (load * k.followers) / d.followers)
      : b,
    );
    h.followUps = h.followUps.map((f) => {
      if (f.trigger.kind !== "p99") return f;
      return { ...f, trigger: { ...f.trigger, above: Math.round((f.trigger.above * k.p99) / d.p99) } };
    });
    return h;
  },
};
