// A link on the floor: an orthogonal ink line with an arrowhead, in one of five styles.
import type { Pt, Track } from "../iso";
import { BAD, INK, WARN } from "../tones";
import type { LinkStyle } from "../types";

const ARROW = 7;

export function arrowHead(pts: Pt[]): Pt[] {
  const [ax, ay] = pts[pts.length - 2], [bx, by] = pts[pts.length - 1];
  const len = Math.hypot(bx - ax, by - ay) || 1;
  const ux = (bx - ax) / len, uy = (by - ay) / len;
  return [[bx, by], [bx - ux * ARROW * 1.6 - uy * ARROW * 0.75, by - uy * ARROW * 1.6 + ux * ARROW * 0.75], [bx - ux * ARROW * 1.6 + uy * ARROW * 0.75, by - uy * ARROW * 1.6 - ux * ARROW * 0.75]];
}

export function LinkPath({ track, style, lit = false }: { track: Track; style: LinkStyle; lit?: boolean }) {
  const d = track.pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  const head = arrowHead(track.pts);
  const colour = style === "cut" ? BAD : style === "warn" ? WARN : lit ? "var(--accent)" : INK;
  const opacity = lit ? 1 : style === "off" ? 0.25 : style === "idle" ? 0.5 : style === "warn" ? 0.85 : 1;
  const dash = style === "async" ? "6 5" : style === "cut" ? "3 4" : undefined;
  const mid = track.pts[Math.floor(track.pts.length / 2)];
  return (
    <g opacity={opacity} data-link-style={style}>
      <path d={d} fill="none" stroke={colour} strokeWidth={lit ? 2.75 : 1.75} strokeDasharray={dash} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <path d={`M${head.map((p) => p.map((n) => n.toFixed(1)).join(" ")).join("L")}Z`} fill={colour} />
      {style === "cut" && (
        <path d={`M${mid[0] - 5} ${mid[1] - 5}l10 10m0 -10l-10 10`} stroke={BAD} strokeWidth={2} vectorEffect="non-scaling-stroke" />
      )}
    </g>
  );
}
