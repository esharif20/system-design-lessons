// A fleet of 10,000 disks as 10,000 dots on one slab, so one dead disk a day reads as 1 in 10,000.
// Each dot of red is one more day; the counter on the front says which day. Under reduced motion it
// rests on day 1.
import { pathOf, project, tile } from "../iso";
import { BAD, INK, type Faces } from "../tones";
import { Block, Footprint } from "./block";

const SIDE = 100; // 100 × 100 disks
const DAYS = 30; // one month, then the loop starts again
const DAY_S = 0.7;
// Fixed pseudo-random cells, so the fleet looks the same on every render.
export const deadDisks: [number, number][] = Array.from({ length: DAYS }, (_, d) => [(d * 37 + 61) % SIDE, (d * 59 + 23) % SIDE]);

export function FleetGrid({ x, y, w, d, h, faces, still }: { x: number; y: number; w: number; d: number; h: number; faces: Faces; still: boolean }) {
  const pad = 0.2;
  const dx = (w - pad * 2) / SIDE, dy = (d - pad * 2) / SIDE;
  const at = (i: number, j: number) => project(x + pad + (i + 0.5) * dx, y + pad + (j + 0.5) * dy, h);
  // One path per row, dashed into SIDE round dots: 10,000 dots in 100 elements.
  const rows = Array.from({ length: SIDE }, (_, j) => {
    const [ax, ay] = at(0, j), [bx, by] = at(SIDE - 1, j);
    const gap = Math.hypot(bx - ax, by - ay) / (SIDE - 1);
    return { d: `M${ax.toFixed(2)} ${ay.toFixed(2)}L${bx.toFixed(2)} ${by.toFixed(2)}`, dash: `0 ${gap.toFixed(4)}` };
  });
  const [lx, ly] = project(x + w / 2, y + d, h / 2);
  const shown = still ? deadDisks.slice(0, 1) : deadDisks;
  const times = (k: number) => ({ values: "0;1", keyTimes: `0;${(k / DAYS).toFixed(4)}`, dur: `${DAYS * DAY_S}s`, calcMode: "discrete" as const, repeatCount: "indefinite" });
  return (
    <g>
      <Footprint x={x} y={y} w={w} d={d} faces={faces} />
      <Block x={x} y={y} w={w} d={d} h={h} faces={faces} chamfer={0.1} />
      <path d={pathOf(tile(x + pad, y + pad, w - pad * 2, d - pad * 2, 0, h))} fill="#fff" />
      {rows.map((r, j) => <path key={j} d={r.d} stroke={INK} strokeOpacity={0.4} strokeWidth={1.1} strokeLinecap="round" strokeDasharray={r.dash} />)}
      {shown.map(([i, j], k) => {
        const [cx, cy] = at(i, j);
        return (
          <g key={k} data-dead={k + 1}>
            {!still && k > 0 && <animate attributeName="opacity" {...times(k)} />}
            <circle cx={cx} cy={cy} r={2.6} fill={BAD} />
            {/* The ring marks today's disk only. */}
            <circle cx={cx} cy={cy} r={6} fill="none" stroke={BAD} strokeWidth={1.5} opacity={still ? 1 : 0}>
              {!still && <animate attributeName="opacity" values={k === 0 ? "1;0" : "0;1;0"} keyTimes={k === 0 ? `0;${(1 / DAYS).toFixed(4)}` : `0;${(k / DAYS).toFixed(4)};${Math.min(1, (k + 1) / DAYS).toFixed(4)}`} dur={`${DAYS * DAY_S}s`} calcMode="discrete" repeatCount="indefinite" />}
            </circle>
          </g>
        );
      })}
      {shown.map((_, k) => (
        <text key={k} x={lx} y={ly} textAnchor="middle" dominantBaseline="middle" fontSize={15} fontWeight={600} fill={INK} opacity={still || k === 0 ? 1 : 0}>
          Day {k + 1}
          {!still && <animate attributeName="opacity" values={k === 0 ? "1;0" : "0;1;0"} keyTimes={k === 0 ? `0;${(1 / DAYS).toFixed(4)}` : `0;${(k / DAYS).toFixed(4)};${Math.min(1, (k + 1) / DAYS).toFixed(4)}`} dur={`${DAYS * DAY_S}s`} calcMode="discrete" repeatCount="indefinite" />}
        </text>
      ))}
    </g>
  );
}
