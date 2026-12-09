// A chamfered box with flat three-tone faces, an ink outline and a white inner edge on the top face.
import { pathOf, prism, tile } from "../iso";
import { INK, type Faces } from "../tones";

export const STROKE = { stroke: INK, strokeWidth: 1.5, strokeLinejoin: "round" as const, vectorEffect: "non-scaling-stroke" as const };

export function Footprint({ x, y, w, d, faces, pad = 0.18 }: { x: number; y: number; w: number; d: number; faces: Faces; pad?: number }) {
  return <path d={pathOf(tile(x, y, w, d, pad))} fill={faces.floor} />;
}

export function Block({ x, y, w, d, h, faces, z0 = 0, chamfer = 0.12, ghost = false, children }: {
  x: number; y: number; w: number; d: number; h: number; faces: Faces; z0?: number; chamfer?: number; ghost?: boolean; children?: React.ReactNode;
}) {
  const c = Math.min(chamfer, h / 2, w / 4, d / 4);
  const f = prism(x, y, w, d, h, c, z0);
  if (ghost) {
    // "To be designed": the outline only, dashed, on a paper fill.
    return <path d={pathOf(f.outline)} fill="var(--paper)" stroke={INK} strokeWidth={1.25} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />;
  }
  // The two back edges of the top face, nudged inwards: a 1px white highlight.
  const inner = [f.top[3], f.top[0], f.top[1]].map(([px, py], i) => [px + (i === 0 ? 2.5 : i === 2 ? -2.5 : 0), py + 1.5] as [number, number]);
  return (
    <g>
      <path d={pathOf(f.left)} fill={faces.left} {...STROKE} />
      <path d={pathOf(f.right)} fill={faces.right} {...STROKE} />
      {c > 0 && <path d={pathOf(f.bevelLeft)} fill={faces.bevelLeft} {...STROKE} strokeWidth={1} />}
      {c > 0 && <path d={pathOf(f.bevelRight)} fill={faces.bevelRight} {...STROKE} strokeWidth={1} />}
      <path d={pathOf(f.top)} fill={faces.top} {...STROKE} />
      <path d={pathOf(inner, false)} fill="none" stroke="#fff" strokeWidth={1} vectorEffect="non-scaling-stroke" opacity={0.9} />
      {children}
    </g>
  );
}
