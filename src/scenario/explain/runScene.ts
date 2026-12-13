// The small scene in "How the run works": ten requests, one box with two places, and a time limit. It
// keeps the simulator's rules (src/sim/des): each request's work is drawn from the same spread around
// the typical time, one that finds no free place stands in line, and its time is the wait plus the work.
import { mulberry32, serviceDraw } from "@/src/sim/rng";

export const PLACES = 2;
export const TYPICAL_S = 0.9;
export const TRAVEL_S = 0.7;
export const LIMIT_S = 2.6;
const SENT = [0.2, 1.1, 2.0, 2.3, 2.5, 2.8, 3.1, 4.6, 5.6, 6.6]; // a bunch in the middle makes a line
const SEED = 3607; // chosen so ten draws look like the spread: most quick, one slow, one line

export type Ride = { id: number; sent: number; arrive: number; start: number; end: number; slot: number; work: number; took: number; late: boolean };

export function ridesOf(seed: number): Ride[] {
  const rng = mulberry32(seed);
  const free = new Array<number>(PLACES).fill(0);
  return SENT.map((sent, id) => {
    const arrive = sent + TRAVEL_S;
    const slot = free.indexOf(Math.min(...free));
    const start = Math.max(arrive, free[slot]);
    const work = serviceDraw(rng, TYPICAL_S, 1);
    const end = (free[slot] = start + work);
    return { id, sent, arrive, start, end, slot, work, took: end - arrive, late: end - arrive > LIMIT_S };
  });
}
export const RIDES = ridesOf(SEED);
export const LOOP_S = Math.max(...RIDES.map((r) => r.end)) + 1.5;

const share = (x: number) => Math.min(1, Math.max(0, x));
export type Dot = { id: number; at: "road" | "line" | "box"; along: number; place: number; slot: number }; // along: 0 to 1; place: 0 is next

export function sceneAt(t: number): { dots: Dot[]; done: Ride[] } {
  const dots = RIDES.flatMap((r): Dot[] => {
    if (t < r.sent || t >= r.end) return [];
    // Those ahead leave the line smoothly as they are taken.
    const place = RIDES.filter((o) => o.id < r.id).reduce((n, o) => n + 1 - share((t - o.start) / 0.2), 0);
    if (t < r.arrive) return [{ id: r.id, at: "road", along: share((t - r.sent) / TRAVEL_S), place, slot: r.slot }];
    return t < r.start ? [{ id: r.id, at: "line", along: 1, place, slot: r.slot }] : [{ id: r.id, at: "box", along: share((t - r.start) / r.work), place: 0, slot: r.slot }];
  });
  return { dots, done: RIDES.filter((r) => t >= r.end) };
}

const waiting = (t: number) => RIDES.filter((r) => t >= r.arrive && t < r.start).length;
// Where the still picture stops: the moment the line is longest.
export const STILL_S = RIDES.map((r) => r.arrive + 0.01).reduce((a, b) => (waiting(b) > waiting(a) ? b : a));
