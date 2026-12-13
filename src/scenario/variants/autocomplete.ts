// GH-101: the search autocomplete slice. One knob, the size of the typing surge (figures ours, for
// practice). Every box stays put, and the budget moves only with the data sent out: the full design holds each size here, and no smaller
// design does, however it is scaled (see fullDesign.c.test.ts).
import type { VariantSpec } from "./core";
import { swap, words } from "./core";

const SIZES = [30_000, 35_000, 40_000];
const PEAK = 10; // the whole service is ten cells

export const prefixSurge: VariantSpec = {
  knobs: [{ id: "size", label: "Requests at the peak", values: SIZES.map((rps, i) => ({ value: i, label: words(rps * PEAK) })) }],
  pub(s, k) {
    const [was, now] = [SIZES[0], SIZES[k.size]];
    s.testCases = s.testCases.map((tc) => ({ ...tc, label: swap(tc.label, `${words(was)} requests`, `${words(now)} requests`), load: { ...tc.load, rps: now } }));
    s.simScale!.noteMd = swap(s.simScale!.noteMd, `${words(was)} requests`, `${words(now)} requests`);
    return s;
  },
  hidden(h, k) {
    const [was, now] = [SIZES[0], SIZES[k.size]];
    const f = h.facts.find((x) => x.id === "f_peak")!;
    f.answer = swap(f.answer, words(was * PEAK), words(now * PEAK));
    f.assume = swap(f.assume!, words(was * PEAK), words(now * PEAK));
    const g = now / was;
    h.estimateBands = h.estimateBands.map((b) => ({ ...b, low: Math.round(b.low * g), high: Math.round(b.high * g) }));
    h.rubric = h.rubric.map((r) => (r.id !== "r_numbers" || now === was ? r : { ...r, guide: swap(swap(r.guide, words(was * PEAK), words(now * PEAK)), words(was), words(now)) }));
    return h;
  },
};
