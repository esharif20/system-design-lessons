// An upright cylinder: two-tone side (lighter left half), flat top, ink outline.
import { ellipseRadii, project } from "../iso";
import type { Faces } from "../tones";
import { STROKE } from "./block";

export function Cylinder({ cx, cy, r, h, faces, z0 = 0, ghost = false }: { cx: number; cy: number; r: number; h: number; faces: Faces; z0?: number; ghost?: boolean }) {
  const [rx, ry] = ellipseRadii(r);
  const [x, yb] = project(cx, cy, z0);
  const yt = yb - (h * 28);
  const f = (n: number) => n.toFixed(2);
  const side = `M${f(x - rx)} ${f(yt)}V${f(yb)}A${f(rx)} ${f(ry)} 0 0 0 ${f(x + rx)} ${f(yb)}V${f(yt)}Z`;
  if (ghost) return <path d={side} fill="var(--paper)" stroke="#14181f" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />;
  const leftHalf = `M${f(x - rx)} ${f(yt)}V${f(yb)}A${f(rx)} ${f(ry)} 0 0 0 ${f(x)} ${f(yb + ry)}V${f(yt + ry)}A${f(rx)} ${f(ry)} 0 0 1 ${f(x - rx)} ${f(yt)}Z`;
  return (
    <g>
      <path d={side} fill={faces.right} {...STROKE} />
      <path d={leftHalf} fill={faces.left} stroke="none" />
      <path d={side} fill="none" {...STROKE} />
      <ellipse cx={x} cy={yt} rx={rx} ry={ry} fill={faces.top} {...STROKE} />
    </g>
  );
}
