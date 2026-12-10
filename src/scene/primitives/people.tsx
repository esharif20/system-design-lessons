// People: a crowd of pawns on a floor slab, a single author pawn, and the followers' timeline tiles.
import { ellipseRadii, pathOf, project, prism, tile } from "../iso";
import { INK, TONES, type Faces } from "../tones";
import { Block, STROKE } from "./block";
import { Cylinder } from "./cylinder";

export function Pawn({ cx, cy, scale = 1, faces = TONES.neutral, z0 = 0 }: { cx: number; cy: number; scale?: number; faces?: Faces; z0?: number }) {
  const r = 0.2 * scale, h = 0.42 * scale;
  const [hx, hy] = project(cx, cy, z0 + h + 0.2 * scale);
  const [hr] = ellipseRadii(0.15 * scale);
  return (
    <g>
      <Cylinder cx={cx} cy={cy} r={r} h={h} faces={faces} z0={z0} />
      <circle cx={hx} cy={hy} r={hr * 0.82} fill={faces.top} {...STROKE} />
    </g>
  );
}

// Pawn count follows the volume on a log scale, so 6,000 reads/s and 600 look different but sane.
export const pawnCount = (perSecond: number): number => Math.min(12, Math.max(3, Math.round(Math.log10(Math.max(1, perSecond)) * 2.4)));

export function Crowd({ x, y, w, d, count, faces }: { x: number; y: number; w: number; d: number; count: number; faces: Faces }) {
  const cols = Math.ceil(Math.sqrt(count));
  const rows = Math.ceil(count / cols);
  const spots: [number, number][] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols && spots.length < count; i++) {
    // Offset alternate rows half a step so the crowd reads as people, not a grid.
    spots.push([x + 0.5 + ((i + (j % 2) * 0.5) * (w - 1)) / cols, y + 0.5 + (j * (d - 1)) / Math.max(1, rows - 1)]);
  }
  spots.sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
  return (
    <g>
      <Block x={x} y={y} w={w} d={d} h={0.12} faces={faces} chamfer={0} />
      {spots.map(([px, py], i) => <Pawn key={i} cx={px} cy={py} z0={0.12} />)}
    </g>
  );
}

export function Author({ x, y, w, d, faces, celebrity }: { x: number; y: number; w: number; d: number; faces: Faces; celebrity?: boolean }) {
  const cx = x + w / 2, cy = y + d / 2;
  return (
    <g>
      {celebrity && <path d={pathOf(tile(x - 0.25, y - 0.25, w + 0.5, d + 0.5))} fill="none" stroke={INK} strokeWidth={1} strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />}
      <Block x={x} y={y} w={w} d={d} h={0.12} faces={faces} chamfer={0} />
      <Pawn cx={cx} cy={cy} z0={0.12} scale={celebrity ? 1.6 : 1.3} />
    </g>
  );
}

export const TILE = 0.8, GAP = 0.3, STACK_MAX = 4;
const SLAB = 0.14;

// 4 x 3 follower tiles; each holds a stack of slabs (posts in that follower's timeline). The stage
// grows the stacks as fan-out copies land (data-slab visibility), or shows two each when static.
export function Followers({ x, y, z0 = 0, faces, staticFill }: { x: number; y: number; z0?: number; faces: Faces; staticFill: boolean }) {
  const tiles: { i: number; tx: number; ty: number }[] = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) tiles.push({ i: j * 4 + i, tx: x + i * (TILE + GAP), ty: y + j * (TILE + GAP) });
  tiles.sort((a, b) => a.tx + a.ty - (b.tx + b.ty));
  return (
    <g>
      {tiles.map(({ i, tx, ty }) => (
        <g key={i} data-tile={i}>
          <Block x={tx} y={ty} w={TILE} d={TILE} h={0.22} z0={z0} faces={faces} chamfer={0.05} />
          {Array.from({ length: STACK_MAX }, (_, k) => {
            const f = prism(tx + 0.12, ty + 0.12, TILE - 0.24, TILE - 0.24, SLAB * 0.8, 0, z0 + 0.22 + k * SLAB);
            return (
              <g key={k} data-slab={k} visibility={staticFill && k < 2 ? "visible" : "hidden"}>
                <path d={pathOf(f.left)} fill={TONES.storage.left} {...STROKE} strokeWidth={1} />
                <path d={pathOf(f.right)} fill={TONES.storage.right} {...STROKE} strokeWidth={1} />
                <path d={pathOf(f.top)} fill={TONES.storage.top} {...STROKE} strokeWidth={1} />
              </g>
            );
          })}
        </g>
      ))}
    </g>
  );
}

// Centre of follower tile i, on the floor, for routing the fan-out copies to it.
export const tileCentre = (x: number, y: number, i: number): [number, number] =>
  [x + (i % 4) * (TILE + GAP) + TILE / 2, y + Math.floor(i / 4) * (TILE + GAP) + TILE / 2];
