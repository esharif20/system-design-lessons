// A disk fleet as a rack of drive bays. Up to 100 bays are drawn; a bigger fleet puts several disks
// behind each bay. A clock ticks in days, weeks, months or years (whichever shows a death within a
// few ticks); each death lights a bay's LED red, then the drive is pulled and a fresh one slotted in.
// The numbers are the model's (disks / MTTF); the bays and the order they die in are ours. Under
// reduced motion the rack rests on the first tick that has a death.
import { pathOf, project, tile } from "../iso";
import { BAD, INK, type Faces } from "../tones";
import type { FleetView } from "../types";
import { Block, Footprint } from "./block";

export const MAX_BAYS = 100;
export const TICKS = 12; // ticks per loop
const TICK_S = 0.8;
const OK_LED = "#16a34a";
const UNITS: { days: number; name: string }[] = [
  { days: 1, name: "Day" },
  { days: 7, name: "Week" },
  { days: 30, name: "Month" },
  { days: 365, name: "Year" },
];

export type FleetClock = {
  bays: number;
  perBay: number; // disks behind each bay
  unit: string;
  perTick: number; // expected deaths per tick
  deaths: number[]; // deaths in tick t (t = 0..TICKS-1), whole numbers whose running sum tracks perTick
  dead: number[][]; // bays lit red in tick t
};

// The smallest unit in which a death shows up within a few ticks.
export function fleetClock({ disks, perDay }: FleetView): FleetClock {
  const n = Math.max(1, Math.round(disks));
  const bays = Math.min(MAX_BAYS, n);
  const unit = UNITS.find((u) => perDay * u.days >= 0.25) ?? UNITS[UNITS.length - 1];
  const perTick = perDay * unit.days;
  const deaths = Array.from({ length: TICKS }, (_, t) => Math.floor(perTick * (t + 1)) - Math.floor(perTick * t));
  // Bays die in a fixed scattered order (a stride coprime with the bay count), so no bay dies twice
  // within one loop while fewer deaths than bays are drawn.
  const stride = [37, 41, 43, 47, 53].find((p) => bays % p !== 0) ?? 1;
  let k = 0;
  const dead = deaths.map((d) => Array.from({ length: Math.min(d, 12) }, () => ((k++) * stride + 7) % bays));
  return { bays, perBay: n / bays, unit: unit.name, perTick, deaths, dead };
}

const fmt = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });

// The clock's two lines sit above the rack's back corner: the rack only falls away below it, so
// nothing there can overlap them, and below the front corner they ran off the stage's foot.
export const LABEL_DY = -38, LABEL_PX = 13, SUB_DY = -22, SUB_PX = 11;
export const tickLabel = (unit: string, t: number, n: number): string =>
  `${unit} ${t + 1} · ${n > 0 ? `${fmt.format(n)} ${n === 1 ? "dies" : "die"}` : "none die"}`;
export const soFarLabel = (sofar: number): string => `${fmt.format(sofar)} so far`;

export function FleetGrid({ x, y, w, d, h, faces, still, fleet }: { x: number; y: number; w: number; d: number; h: number; faces: Faces; still: boolean; fleet?: FleetView }) {
  const clock = fleetClock(fleet ?? { disks: 10_000, perDay: 10_000 / (30 * 365) });
  const cols = Math.min(10, clock.bays), rows = Math.ceil(clock.bays / cols);
  const pad = 0.25, base = Math.min(0.3, h / 3);
  const cw = (w - pad * 2) / cols, cd = (d - pad * 2) / Math.max(rows, 1);
  const bw = cw * 0.72, bd = cd * 0.72, bh = Math.min(0.35, h / 3);
  // The first tick with a death, for reduced motion.
  const restAt = Math.max(0, clock.deaths.findIndex((n) => n > 0));
  const dur = `${TICKS * TICK_S}s`;
  const keyTimes = Array.from({ length: TICKS }, (_, t) => (t / TICKS).toFixed(4)).join(";");
  // A bay's state each tick: 0 fine, 1 dead (LED red), 2 pulled (the slot empty, then refilled).
  const state = Array.from({ length: clock.bays }, () => Array<number>(TICKS).fill(0));
  clock.dead.forEach((list, t) => list.forEach((b) => {
    state[b][t] = 1;
    if (t + 1 < TICKS) state[b][t + 1] = 2;
  }));
  const at = still ? restAt : -1;
  let total = 0;
  const sofar = clock.deaths.map((n) => (total += n));
  const bh0 = Math.min(0.35, h / 3);
  const [lx, ly] = project(x, y, Math.min(0.3, h / 3) + bh0); // the back corner, on top of the bays
  return (
    <g data-fleet={clock.bays} data-unit={clock.unit}>
      <Footprint x={x} y={y} w={w} d={d} faces={faces} />
      <Block x={x} y={y} w={w} d={d} h={base} faces={faces} chamfer={0.06} />
      {Array.from({ length: clock.bays }, (_, b) => {
        const i = b % cols, j = Math.floor(b / cols);
        const bx = x + pad + i * cw + (cw - bw) / 2, by = y + pad + j * cd + (cd - bd) / 2;
        const s = state[b];
        const anim = !still && s.some((v) => v > 0);
        const rest = at >= 0 ? s[at] : 0;
        const [ex, ey] = project(bx + bw * 0.5, by + bd * 0.85, base + bh);
        return (
          <g key={b} data-bay={b} opacity={rest === 2 ? 0.15 : 1}>
            {anim && <animate attributeName="opacity" values={s.map((v) => (v === 2 ? 0.15 : 1)).join(";")} keyTimes={keyTimes} dur={dur} calcMode="discrete" repeatCount="indefinite" />}
            <Block x={bx} y={by} w={bw} d={bd} h={bh} z0={base} faces={faces} chamfer={0.03} />
            {/* A dead drive's top glows red, so one death reads even among 100 bays. */}
            <path d={pathOf(tile(bx, by, bw, bd, 0, base + bh))} fill={BAD} opacity={rest === 1 ? 0.75 : 0}>
              {anim && <animate attributeName="opacity" values={s.map((v) => (v === 1 ? 0.75 : 0)).join(";")} keyTimes={keyTimes} dur={dur} calcMode="discrete" repeatCount="indefinite" />}
            </path>
            <circle cx={ex} cy={ey} r={2.4} fill={rest === 1 ? BAD : OK_LED} data-led={rest === 1 ? "dead" : "ok"}>
              {anim && <animate attributeName="fill" values={s.map((v) => (v === 1 ? BAD : OK_LED)).join(";")} keyTimes={keyTimes} dur={dur} calcMode="discrete" repeatCount="indefinite" />}
            </circle>
          </g>
        );
      })}
      {clock.deaths.map((n, t) => {
        if (still && t !== restAt) return null;
        const vis = (k: number) => (k === t ? 1 : 0);
        return (
          <text key={t} x={lx} y={ly + LABEL_DY} textAnchor="middle" fontSize={LABEL_PX} fontWeight={600} fill={n > 0 ? BAD : INK} opacity={still || t === 0 ? 1 : 0} data-tick={t}>
            <tspan>{tickLabel(clock.unit, t, n)}</tspan>
            <tspan x={lx} y={ly + SUB_DY} fontSize={SUB_PX} fontWeight={400}>{soFarLabel(sofar[t])}</tspan>
            {!still && <animate attributeName="opacity" values={Array.from({ length: TICKS }, (_, k) => vis(k)).join(";")} keyTimes={keyTimes} dur={dur} calcMode="discrete" repeatCount="indefinite" />}
          </text>
        );
      })}
    </g>
  );
}
