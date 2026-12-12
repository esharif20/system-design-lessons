// GH-93 pilot slice 2: ticketing, the event page under a rush. Two knobs, the buyers on the page and
// how often each tries to hold a seat (figures ours, for practice):
//   page loads a second     = buyers / 25 s                  500,000 / 25 = 20,000
//   seat map reads a second = buyers / 10 s                  50,000
//   hold attempts a second  = buyers / retry                 500,000 / 4 s = 125,000
//   payments a second       = 500 in the cell                about half the holds let through
//   the cell that runs      = 1/10 of the rush               2,000 + 5,000 + 12,500 + 500 = 20,000
//   after the rush          = holds fall to 250              2,000 + 5,000 + 250 + 500 = 7,750
//   answered, at least      = pages + seat maps + 500 holds + 500 payments
// The admit rate stays 1,000 a second in the cell: it is set by the database, not by the crowd.
import type { VariantSpec } from "./core";
import { scaleBand, swap, words } from "./core";

export const CELL = 10; // the run is 1/CELL of the rush (simScale.fraction)
const PAGE_S = 25;
const MAP_S = 10;
const PAID = 500; // payments a second in the cell
const CALM_HOLDS = 250; // holds a second in the cell once the rush is over
const CALM = ["orders-down", "seats-down"]; // the cases that run after the rush

export function cellLoad(buyers: number, retry: number, calm = false) {
  const pages = Math.round(buyers / CELL / PAGE_S);
  const maps = Math.round(buyers / CELL / MAP_S);
  const holds = calm ? CALM_HOLDS : Math.round(buyers / CELL / retry / 100) * 100;
  const rps = pages + maps + holds + PAID;
  const share = (n: number) => Number((n / rps).toFixed(4));
  const shares = { view_page: share(pages), seat_map: share(maps), hold_seat: share(holds) };
  const rest = Number((1 - shares.view_page - shares.seat_map - shares.hold_seat).toFixed(4));
  return { rps, holds, rates: { view_page: pages, seat_map: maps, hold_seat: holds, confirm: PAID } as Record<string, number>, answered: pages + maps + 500 + PAID, shares: { ...shares, confirm: rest } as Record<string, number> };
}

export const eventPage: VariantSpec = {
  knobs: [
    { id: "buyers", label: "On the page at 10:00", values: [{ value: 500_000, label: "500,000" }, { value: 400_000, label: "400,000" }, { value: 800_000, label: "800,000" }] },
    { id: "retry", label: "Seconds between hold attempts", values: [{ value: 4, label: "4 seconds" }, { value: 5, label: "5 seconds" }, { value: 3, label: "3 seconds" }] },
  ],
  pub(s, k, d) {
    const now = cellLoad(k.buyers, k.retry);
    const was = cellLoad(d.buyers, d.retry);
    s.briefMd = swap(s.briefMd, `about ${words(d.buyers)} people`, `about ${words(k.buyers)} people`);
    s.testCases = s.testCases.map((tc) => {
      const calm = CALM.includes(tc.id);
      const [now, was] = [cellLoad(k.buyers, k.retry, calm), cellLoad(d.buyers, d.retry, calm)];
      return {
      ...tc,
      label: tc.label.includes(`${words(was.rps)} requests`) ? swap(tc.label, `${words(was.rps)} requests`, `${words(now.rps)} requests`) : tc.label,
      load: { ...tc.load, rps: now.rps, operations: tc.load.operations.map((o) => ({ ...o, share: now.shares[o.name] })) },
      // The 10:00 ramp scales with the crowd, each operation by its own rate.
      ...(tc.schedule && { schedule: tc.schedule.map((g) => {
        const f = now.rates[g.op!] / was.rates[g.op!];
        return { ...g, rps: Math.round(g.rps * f), ...(g.toRps !== undefined && { toRps: Math.round(g.toRps * f) }) };
      }) }),
      invariants: tc.invariants.map((i) => (i.kind === "throughput_at_least" ? { ...i, rps: now.answered } : i)),
      };
    });
    if (s.simScale) s.simScale = { ...s.simScale, noteMd: swap(swap(s.simScale.noteMd, `${words(d.buyers / CELL)} buyers`, `${words(k.buyers / CELL)} buyers`), `${words(was.rps)} requests`, `${words(now.rps)} requests`) };
    s.referenceSolutions = s.referenceSolutions.map((r) => ({
      ...r,
      whyMd: r.whyMd.split(`${words(was.holds)} `).join(`${words(now.holds)} `),
    }));
    return s;
  },
  hidden(h, k, d) {
    const edit = (id: string, from: string, to: string) => {
      const f = h.facts.find((x) => x.id === id);
      if (!f) return;
      f.answer = swap(f.answer, from, to);
      if (f.assume?.includes(from)) f.assume = swap(f.assume, from, to);
    };
    edit("f_fans", words(d.buyers), words(k.buyers));
    edit("f_retry", `every ${d.retry} seconds`, `every ${k.retry} seconds`);
    const attempts = (b: number, retry: number) => Math.round(b / retry / 100) * 100;
    h.estimateBands = h.estimateBands.map((b) => scaleBand(b, b.id === "holds_per_s" ? (k.buyers / k.retry) / (d.buyers / d.retry) : k.buyers / d.buyers));
    h.rubric = h.rubric.map((r) =>
      r.id !== "r_numbers" ? r : {
        ...r,
        guide: swap(
          swap(r.guide, `${words(attempts(d.buyers, d.retry))} attempts a second from ${words(d.buyers)} buyers every ${d.retry} seconds`, `${words(attempts(k.buyers, k.retry))} attempts a second from ${words(k.buyers)} buyers every ${k.retry} seconds`),
          `cell's ${words(cellLoad(d.buyers, d.retry).holds)}`,
          `cell's ${words(cellLoad(k.buyers, k.retry).holds)}`,
        ),
      },
    );
    return h;
  },
};
