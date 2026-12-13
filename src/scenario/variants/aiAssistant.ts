// GH-102: the AI assistant's model bill. One knob, questions a second at the busiest hour (figures ours,
// for practice). The bill is per call, so the budget grows with the load; the app tier and the
// models' limits are far from full at every size, so the designs are unchanged.
import type { ScenarioHidden } from "@/src/contracts";
import type { VariantSpec } from "./core";
import { swap, words } from "./core";

type Size = { rps: number };
// The run also opens conversations and hands customers over: five requests for every four questions.
const PER_QUESTION = 1.25;
const SIZES: Size[] = [
  { rps: 20 },
  { rps: 25 },
  { rps: 30 },
];
const edit = (h: ScenarioHidden, id: string, from: string, to: string) => {
  const f = h.facts.find((x) => x.id === id);
  if (!f || from === to) return;
  f.answer = swap(f.answer, from, to);
  if (f.assume) f.assume = swap(f.assume, from, to);
};

export const modelBill: VariantSpec = {
  knobs: [{ id: "size", label: "Questions a second at the busiest hour", values: SIZES.map((s, i) => ({ value: i, label: words(s.rps) })) }],
  pub(s, k) {
    const [was, now] = [SIZES[0], SIZES[k.size]];
    if (was === now) return s;
    const say = (t: string) => swap(t, `${words(was.rps)} questions`, `${words(now.rps)} questions`);
    s.testCases = s.testCases.map((tc) => ({
      ...tc,
      label: say(tc.label),
      load: { ...tc.load, rps: now.rps * PER_QUESTION },
    }));
    s.simScale!.noteMd = say(s.simScale!.noteMd);
    return s;
  },
  hidden(h, k) {
    const [was, now] = [SIZES[0], SIZES[k.size]];
    if (was === now) return h;
    edit(h, "f_peak", `${words(was.rps)} questions`, `${words(now.rps)} questions`);
    const f = now.rps / was.rps;
    h.estimateBands = h.estimateBands.map((b) => ({ ...b, low: Math.round(b.low * f), high: Math.round(b.high * f) }));
    return h;
  },
};
