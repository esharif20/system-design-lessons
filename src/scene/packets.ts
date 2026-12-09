// Illustrative packets on one GSAP ticker. The simulator has no trace, so packets show the kind and
// rough volume of work, never a count: chips and pills carry the real numbers.
// Each frame writes `transform` on pooled <use> elements; there is no React state per frame.
import { pointAt, type Track } from "./iso";
import type { Op } from "./types";

export const MAX_PACKETS = 120;
export const MAX_PACKETS_PHONE = 40;
const SPEED = 150; // scene units per second
const STAGGER = 0.05; // seconds between the copies of one fan-out burst

// Visual events per second on a link: clamp(1, 10, log10(perSecond)) (spec §5).
export const visualRate = (perSecond: number): number => Math.min(10, Math.max(1, Math.log10(Math.max(1, perSecond))));
// Copies drawn per fan-out event.
export const burstSize = (fanout = 1): number => Math.max(1, Math.min(12, Math.round(fanout)));

export type Lane = {
  op: Op;
  eventsPerSecond: number;
  burst: number;
  tracks: Track[]; // one per burst copy (followers tiles), or a single track for every copy
  onArrive?: (copy: number) => void;
};

type Packet = { el: SVGUseElement; lane: number; copy: number; dist: number; delay: number; live: boolean };

export class PacketField {
  private pool: Packet[] = [];
  private lanes: Lane[] = [];
  private due: number[] = [];

  constructor(private layer: SVGGElement, private max: number, private prefix: string) {
    const ns = "http://www.w3.org/2000/svg";
    for (let i = 0; i < max; i++) {
      const el = document.createElementNS(ns, "use") as SVGUseElement;
      el.setAttribute("visibility", "hidden");
      layer.appendChild(el);
      this.pool.push({ el, lane: 0, copy: 0, dist: 0, delay: 0, live: false });
    }
  }

  set(lanes: Lane[]) {
    this.lanes = lanes;
    // Stagger the first event on each lane so a step does not start with every packet in a line.
    this.due = lanes.map((l, i) => (i * 0.17) % (1 / l.eventsPerSecond));
    for (const p of this.pool) this.hide(p);
  }

  step(dt: number) {
    if (dt <= 0) return;
    this.lanes.forEach((lane, li) => {
      this.due[li] -= dt;
      while (this.due[li] <= 0) {
        this.due[li] += 1 / lane.eventsPerSecond;
        for (let c = 0; c < lane.burst; c++) this.spawn(li, c, c * STAGGER);
      }
    });
    for (const p of this.pool) {
      if (!p.live) continue;
      if (p.delay > 0) { p.delay -= dt; continue; }
      const lane = this.lanes[p.lane];
      const t = lane.tracks[Math.min(p.copy, lane.tracks.length - 1)];
      p.dist += SPEED * dt;
      if (p.dist >= t.length) {
        lane.onArrive?.(p.copy);
        this.hide(p);
        continue;
      }
      const [x, y] = pointAt(t, p.dist);
      p.el.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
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

  private spawn(lane: number, copy: number, delay: number) {
    const p = this.pool.find((x) => !x.live);
    if (!p) return; // at the cap: drop the packet rather than grow
    p.live = true; p.lane = lane; p.copy = copy; p.dist = 0; p.delay = delay;
    p.el.setAttribute("href", `#${this.prefix}-pkt-${this.lanes[lane].op}`);
  }

  private hide(p: Packet) {
    p.live = false;
    p.el.setAttribute("visibility", "hidden");
  }
}
