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

// What the crowd sets, by requests a second in the zone.
// - The full design's database: enough that the last rider hears within a minute in most draws of the
//   numbers, the slow store included. Six consumers for each claim it makes at once: fewer leave it idle,
//   many more crowd out the status reads.
// - The shift's factor: every size breaks, and a larger database alone mends it. One factor cannot do
//   both: 8,000 requests a second hold at 3 times, and the gateway is full before 20,000 reach 2.5.
// - Gateways and ride servers: only the largest crowd needs more, to have room for its shift.
const SIZES = [
  { upTo: 8_000, db: 8, factor: 3.5, says: "Three and a half times" },
  { upTo: 10_000, db: 8, factor: 3, says: "Three times" },
  { upTo: 13_500, db: 10, factor: 2.5, says: "Two and a half times" },
  { upTo: 15_000, db: 10, factor: 2, says: "Twice" },
  { upTo: 17_000, db: 11, factor: 2, says: "Twice" },
  { upTo: Infinity, db: 13, factor: 2, says: "Twice", pools: { gw: 19, app: 17 } },
];
const CONSUMERS_PER_CLAIM = 6;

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
    const [from, to] = [was, now].map((x) => SIZES.find((y) => x.requests <= y.upTo)!);
    const params: Record<string, Record<string, number>> = {
      db: { concurrency: to.db },
      queue: { consumers: to.db * CONSUMERS_PER_CLAIM },
      ...(to.pools && { gw: { instances: to.pools.gw }, app: { instances: to.pools.app } }),
    };
    s.referenceSolutions = s.referenceSolutions.map((r) =>
      r.id !== "full-design" ? r : { ...r, graph: { ...r.graph, nodes: r.graph.nodes.map((n) => (params[n.id] ? ({ ...n, params: { ...n.params, ...params[n.id] } } as typeof n) : n)) } },
    );
    if (s.shift) {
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
    // Against one default database; the full design's is larger for the bigger crowds.
    const sum = (requests: number, window: number) => `${words(requests)} requests arrive, so the backlog grows by ${words(requests - 4000)} a second. After ${window} seconds that is ${words((requests - 4000) * window)}, which takes about ${Math.round(((requests - 4000) * window) / 4000)} seconds`;
    h.rubric = h.rubric.map((r) => (r.id !== "r_queue" ? r : { ...r, guide: swap(r.guide, sum(zoneLoad(d.riders, d.window).requests, d.window), sum(zoneLoad(k.riders, k.window).requests, k.window)) }));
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
