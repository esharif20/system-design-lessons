// Illustrative packets on one GSAP ticker. The simulator has no trace, so packets show the kind and
// rough volume of work, never a count: chips and pills carry the real numbers.
// Each frame writes `transform` on pooled <use> elements; there is no React state per frame.
import { pointAt, type Track } from "./iso";
import type { Op, PacketTint } from "./types";

export const MAX_PACKETS = 120;
export const MAX_PACKETS_PHONE = 40;
const SPEED = 140; // scene units per second
const MIN_GAP = 24; // minimum spacing in scene units between packets on the same track
const START_INSET = 3; // start clear of the source face
const END_INSET = 13; // retire cleanly before the arrowhead base so packets never sit on the tip
const FADE_SPAN = 8; // scene units for smooth fade-in at source and fade-out at target
const FAN_COPIES = 4; // single-track fan-out draws a crisp, evenly spaced fan of 4 packets
const FAN_SPREAD = 5.5; // max perpendicular spread per copy step (scene units) so bursts stay tight on the link
const FAN_STAGGER = 0.14; // ~20 scene units along the track between packets of one fan-out burst
const MULTI_STAGGER = 0.07; // stagger across distinct tracks

// Visual events per second on a link: clamp(1, 10, log10(perSecond)) (spec §5).
export const visualRate = (perSecond: number): number => Math.min(10, Math.max(1, Math.log10(Math.max(1, perSecond))));
// Event rates for one step's flows. Each flow weighs its rate times its fan-out (the copies it
// really makes). The heaviest flow keeps the log scale above, so more load still reads as more
// beads, and every other flow is drawn in proportion to it: 97% reads against 3% writes looks like
// 30:1, not 2:1. A fan-out event draws a burst of copies on top, so fan-out reads a little heavier
// than it is; dividing by the burst left the step about fan-out with almost nothing moving. A
// running flow never drops below MIN_RATE events a second.
export const MIN_RATE = 0.08; // one event every ~12 s
export function flowRates(perSecond: number[], fanout: (number | undefined)[] = []): number[] {
  const weight = perSecond.map((p, i) => Math.max(0, p) * Math.max(1, fanout[i] ?? 1));
  const max = Math.max(0, ...weight);
  if (max <= 0) return perSecond.map(() => 0);
  const top = visualRate(max);
  return weight.map((w, i) => (w > 0 ? Math.max(MIN_RATE, (top * w) / max) : 0));
}

// Copies drawn per fan-out event.
export const burstSize = (fanout = 1): number => Math.max(1, Math.min(12, Math.round(fanout)));

export type Lane = {
  op: Op;
  link?: string;
  tint?: PacketTint;
  speed?: number; // multiplier on SPEED (e.g. 0.45 for a slow straggler call)
  eventsPerSecond: number;
  burst: number;
  tracks: Track[]; // one per burst copy (followers tiles), or a single track for every copy
  onArrive?: (copy: number) => void;
};

type Packet = {
  el: SVGUseElement;
  lane: number;
  copy: number;
  fanCount: number;
  dist: number;
  delay: number;
  live: boolean;
};

// Unit tangent and normal along the track segment at distance `dist`.
function frameAt(t: Track, dist: number): { ux: number; uy: number; nx: number; ny: number } {
  const d = Math.max(0, Math.min(t.length, dist));
  let i = 1;
  while (i < t.cum.length - 1 && t.cum[i] < d) i++;
  const [ax, ay] = t.pts[i - 1], [bx, by] = t.pts[i];
  const len = Math.hypot(bx - ax, by - ay) || 1;
  const ux = (bx - ax) / len, uy = (by - ay) / len;
  return { ux, uy, nx: -uy, ny: ux };
}

// Pure packet position & heading along a track, shared by PacketField and tests.
export function packetPosition(t: Track, dist: number, copy: number, fanCount: number): { x: number; y: number; deg: number; opacity: number } | null {
  const endDist = Math.max(START_INSET + 2, t.length - END_INSET);
  if (dist < START_INSET || dist >= endDist) return null;
  let [x, y] = pointAt(t, dist);
  const { ux, uy, nx, ny } = frameAt(t, dist);
  if (fanCount > 1 && endDist > START_INSET + 2) {
    const frac = (dist - START_INSET) / (endDist - START_INSET);
    const spread = Math.sin(Math.max(0, Math.min(1, frac)) * Math.PI);
    const offset = (copy - (fanCount - 1) / 2) * FAN_SPREAD * spread;
    x += nx * offset;
    y += ny * offset;
  }
  const deg = (Math.atan2(uy, ux) * 180) / Math.PI;
  const fadeIn = Math.min(1, (dist - START_INSET + 2) / FADE_SPAN);
  const fadeOut = Math.min(1, (endDist - dist) / FADE_SPAN);
  const opacity = Math.max(0.15, Math.min(fadeIn, fadeOut));
  return { x, y, deg, opacity };
}

export class PacketField {
  private pool: Packet[] = [];
  private lanes: Lane[] = [];
  private due: number[] = [];
  private lit: Set<string> | null = null;

  constructor(private layer: SVGGElement, private max: number, private prefix: string) {
    const ns = "http://www.w3.org/2000/svg";
    for (let i = 0; i < max; i++) {
      const el = document.createElementNS(ns, "use") as SVGUseElement;
      el.setAttribute("visibility", "hidden");
      layer.appendChild(el);
      this.pool.push({ el, lane: 0, copy: 0, fanCount: 1, dist: 0, delay: 0, live: false });
    }
  }

  set(lanes: Lane[]) {
    this.lanes = lanes;
    // Stagger the first event on each lane so a step does not start with every packet in a line.
    this.due = lanes.map((l, i) => (i * 0.21) % this.intervalOf(l));
    for (const p of this.pool) this.hide(p);
  }

  // Dim packets off the lit links (hover and explain); null lights all. Applied at once, so it
  // also holds while the stage is paused.
  light(lit: Set<string> | null) {
    this.lit = lit;
    for (const p of this.pool) if (p.live) p.el.style.opacity = this.shade(p.lane);
  }

  private shade(lane: number): string {
    return this.lit && !this.lit.has(this.lanes[lane].link ?? "") ? "0.35" : "";
  }

  private intervalOf(lane: Lane): number {
    const base = 1 / Math.max(0.5, lane.eventsPerSecond);
    if (lane.burst > 1 && lane.tracks.length === 1) {
      const count = Math.min(lane.burst, FAN_COPIES);
      return Math.max(base, count * FAN_STAGGER + 0.42);
    }
    if (lane.burst > 1) {
      return Math.max(base, Math.min(lane.burst, lane.tracks.length) * MULTI_STAGGER + 0.35);
    }
    // Single stream: never emit packets closer together than MIN_GAP scene units.
    return Math.max(base, MIN_GAP / SPEED);
  }

  step(dt: number) {
    if (dt <= 0) return;
    this.lanes.forEach((lane, li) => {
      this.due[li] -= dt;
      const interval = this.intervalOf(lane);
      const singleFan = lane.burst > 1 && lane.tracks.length === 1;
      const count = singleFan ? Math.min(lane.burst, FAN_COPIES) : lane.burst;
      const stagger = singleFan ? FAN_STAGGER : MULTI_STAGGER;
      while (this.due[li] <= 0) {
        this.due[li] += interval;
        for (let c = 0; c < count; c++) this.spawn(li, c, singleFan ? count : 1, c * stagger);
      }
    });
    for (const p of this.pool) {
      if (!p.live) continue;
      if (p.delay > 0) { p.delay -= dt; continue; }
      const lane = this.lanes[p.lane];
      const t = lane.tracks[Math.min(p.copy, lane.tracks.length - 1)];
      p.dist += SPEED * (lane.speed ?? 1) * dt;
      const pos = packetPosition(t, p.dist, p.copy, p.fanCount);
      if (!pos) {
        lane.onArrive?.(p.copy);
        this.hide(p);
        continue;
      }
      const transform =
        lane.op === "fail"
          ? `translate(${pos.x.toFixed(1)} ${pos.y.toFixed(1)})`
          : `translate(${pos.x.toFixed(1)} ${pos.y.toFixed(1)}) rotate(${pos.deg.toFixed(1)})`;
      p.el.setAttribute("transform", transform);
      p.el.setAttribute("opacity", pos.opacity.toFixed(2));
      p.el.style.opacity = this.shade(p.lane);
      p.el.setAttribute("visibility", "visible");
    }
  }

  live(): number {
    return this.pool.filter((p) => p.live).length;
  }

  destroy() {
    for (const p of this.pool) p.el.remove();
    this.pool = [];
  }

  private spawn(lane: number, copy: number, fanCount: number, delay: number) {
    const p = this.pool.find((x) => !x.live);
    if (!p) return; // at the cap: drop the packet rather than grow
    p.live = true; p.lane = lane; p.copy = copy; p.fanCount = fanCount; p.dist = START_INSET; p.delay = delay;
    const laneObj = this.lanes[lane];
    p.el.setAttribute("href", `#${this.prefix}-pkt-${laneObj.tint ?? laneObj.op}`);
  }

  private hide(p: Packet) {
    p.live = false;
    p.el.setAttribute("visibility", "hidden");
  }
}
