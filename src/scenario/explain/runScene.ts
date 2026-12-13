// The small scene in "How the run works": ten requests, one box that serves one at a time, and a time
// limit. The waits are worked out, not drawn by hand, so the picture keeps the simulator's rule: a
// request that finds the box busy stands in line, and its time is the wait plus the work.
export const SERVICE_S = 0.6;
export const TRAVEL_S = 0.7;
export const LIMIT_S = 1.5;
const SENT = [0.2, 1.3, 2.4, 2.6, 2.8, 2.95, 4.9, 5.9, 7.0, 7.5]; // a bunch in the middle makes a line
export const LOOP_S = 10.5;

export type Ride = { id: number; sent: number; arrive: number; start: number; end: number; took: number; late: boolean };

export const RIDES: Ride[] = SENT.reduce<Ride[]>((all, sent, id) => {
  const arrive = sent + TRAVEL_S;
  const start = Math.max(arrive, all.at(-1)?.end ?? 0);
  const end = start + SERVICE_S;
  return [...all, { id, sent, arrive, start, end, took: end - arrive, late: end - arrive > LIMIT_S }];
}, []);

const share = (x: number) => Math.min(1, Math.max(0, x));
export type Dot = { id: number; at: "road" | "line" | "box"; along: number; place: number }; // along: 0 to 1; place: 0 is next

export function sceneAt(t: number): { dots: Dot[]; done: Ride[] } {
  const dots = RIDES.flatMap((r): Dot[] => {
    if (t < r.sent || t >= r.end) return [];
    // Those ahead leave the line smoothly as they are taken.
    const place = RIDES.filter((o) => o.id < r.id).reduce((n, o) => n + 1 - share((t - o.start) / 0.2), 0);
    if (t < r.arrive) return [{ id: r.id, at: "road", along: share((t - r.sent) / TRAVEL_S), place }];
    return t < r.start ? [{ id: r.id, at: "line", along: 1, place }] : [{ id: r.id, at: "box", along: share((t - r.start) / SERVICE_S), place: 0 }];
  });
  return { dots, done: RIDES.filter((r) => t >= r.end) };
}
