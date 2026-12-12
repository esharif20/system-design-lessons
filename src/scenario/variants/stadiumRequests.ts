// GH-93 slice 3: ride requests as a stadium empties. Two knobs, the riders and how quickly they all
// ask (figures ours, for practice):
//   requests a second     = riders / window        160,000 / 10 s = 16,000
//   status reads a second = riders / 20 s          8,000
//   driver positions      = 16,000 drivers / 4 s   4,000 in the zone, whatever the crowd
//   the zone that runs    = half the crowd         8,000 + 4,000 + 4,000 = 16,000
import type { VariantSpec } from "./core";
import { round2, scaleBand, swap, words } from "./core";

export const ZONES = 2; // the run is one pickup zone of two (simScale.fraction)
const STATUS_S = 20;
const PINGS = 4000; // driver positions a second in the zone

export function zoneLoad(riders: number, window: number) {
  const requests = Math.round(riders / ZONES / window / 100) * 100;
  const reads = Math.round(riders / ZONES / STATUS_S / 100) * 100;
  const rps = requests + reads + PINGS;
  const request = Number((requests / rps).toFixed(4));
  const status = Number((reads / rps).toFixed(4));
  return { requests, rps, shares: { request_ride: request, ride_status: status, driver_ping: Number((1 - request - status).toFixed(4)) } as Record<string, number> };
}

// The shift's factor falls as the crowd grows: every size breaks, and the same two changes mend it. One
// factor cannot do both: 8,000 requests a second hold at 3 times, and 20,000 cannot be mended at 2.5.
const SHIFTS = [
  { upTo: 8_000, factor: 3.5, says: "Three and a half times" },
  { upTo: 10_000, factor: 3, says: "Three times" },
  { upTo: 13_500, factor: 2.5, says: "Two and a half times" },
  { upTo: Infinity, factor: 2, says: "Twice" },
];

export const stadiumRequests: VariantSpec = {
  knobs: [
    { id: "riders", label: "Asking for a ride", values: [{ value: 160_000, label: "160,000" }, { value: 200_000, label: "200,000" }, { value: 240_000, label: "240,000" }] },
    { id: "window", label: "All asking within", values: [{ value: 10, label: "10 seconds" }, { value: 8, label: "8 seconds" }, { value: 6, label: "6 seconds" }] },
  ],
  pub(s, k, d) {
    const now = zoneLoad(k.riders, k.window);
    const was = zoneLoad(d.riders, d.window);
    s.briefMd = swap(s.briefMd, `about ${words(d.riders)} people`, `about ${words(k.riders)} people`);
    s.testCases = s.testCases.map((tc) => ({
      ...tc,
      label: tc.label.includes(`${words(was.rps)} requests`) ? swap(tc.label, `${words(was.rps)} requests`, `${words(now.rps)} requests`) : tc.label,
      load: { ...tc.load, rps: now.rps, operations: tc.load.operations.map((o) => ({ ...o, share: now.shares[o.name] })) },
    }));
    if (s.simScale) s.simScale = { ...s.simScale, noteMd: swap(swap(s.simScale.noteMd, `${words(d.riders / ZONES)} riders`, `${words(k.riders / ZONES)} riders`), `${words(was.rps)} requests`, `${words(now.rps)} requests`) };
    if (s.shift) {
      const [from, to] = [was, now].map((x) => SHIFTS.find((y) => x.requests <= y.upTo)!);
      s.shift = { ...s.shift, id: `requests-x${to.factor}`, factor: to.factor, label: swap(s.shift.label, from.says, to.says) };
    }
    const per = (t: string) => t.split(`${words(was.requests)} `).join(`${words(now.requests)} `);
    s.referenceSolutions = s.referenceSolutions.map((r) => ({ ...r, whyMd: per(r.whyMd) }));
    s.pairs = s.pairs.map((p) => ({ ...p, flipMd: per(p.flipMd) }));
    return s;
  },
  hidden(h, k, d) {
    const edit = (id: string, from: string, to: string) => {
      const f = h.facts.find((x) => x.id === id);
      if (!f) return;
      f.answer = swap(f.answer, from, to);
      if (f.assume?.includes(from)) f.assume = swap(f.assume, from, to);
    };
    edit("f_riders", words(d.riders), words(k.riders));
    edit("f_surge", `${d.window} seconds`, `${k.window} seconds`);
    const asked = (riders: number, window: number) => round2(riders / window);
    h.estimateBands = h.estimateBands.map((b) => scaleBand(b, b.id === "requests_per_s" ? (k.riders / k.window) / (d.riders / d.window) : k.riders / d.riders));
    h.rubric = h.rubric.map((r) =>
      r.id !== "r_numbers" ? r : {
        ...r,
        guide: swap(
          swap(r.guide, `${words(asked(d.riders, d.window))} requests a second from ${words(d.riders)} riders in ${d.window} seconds`, `${words(asked(k.riders, k.window))} requests a second from ${words(k.riders)} riders in ${k.window} seconds`),
          `zone's ${words(zoneLoad(d.riders, d.window).requests)}`,
          `zone's ${words(zoneLoad(k.riders, k.window).requests)}`,
        ),
      },
    );
    return h;
  },
};
