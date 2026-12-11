// A cells block (chapter 3): a thin slab whose top face is ruled into cells, for a log file of
// records, a B-tree page of keys, one column's file or a bit array. Each step says which cells are
// filled, read, superseded or torn, what short text they carry, and where a reader head goes.
import { pathOf, tile, topFaceMatrix } from "../iso";
import { cellsGrid, CELL_D, CELL_L, CELLS_PAD, sizeOf } from "../geometry";
import { BAD, INK, OP_COLOUR, type Faces } from "../tones";
import type { CellView, Entity } from "../types";
import { Block, Footprint } from "./block";

const HIT = OP_COLOUR.read;
const STEP_S = 0.35; // seconds the sweeping head rests on each cell
const GAP = 0.08; // cells, between neighbouring cells

// The floor rectangle of cell i: index runs along the strip, then row by row.
export function cellRect(e: Entity, i: number): { x: number; y: number; w: number; d: number } {
  const { across } = cellsGrid(e);
  const k = e.scale ?? 1;
  const [c, r] = e.variant === "column" ? [0, i] : [i % across, Math.floor(i / across)];
  return {
    x: e.at[0] + (CELLS_PAD + c * CELL_L + GAP / 2) * k,
    y: e.at[1] + (CELLS_PAD + r * CELL_D + GAP / 2) * k,
    w: (CELL_L - GAP) * k,
    d: (CELL_D - GAP) * k,
  };
}

// Font size, in the 24-unit top-face box, that fits `text` inside one cell with a margin each side,
// so long numbers in neighbouring cells (the warehouse cube's 178.36 beside SUM) never touch.
export const CELL_TEXT_W = 19;
export const cellFont = (text: string): number => Math.min(11, CELL_TEXT_W / (0.58 * Math.max(1, text.length)));

// The reader head: a ring that steps from cell 0 to `head` (discrete SMIL, like the table cursor),
// or sits on `head` when it jumps there or motion is reduced.
function Head({ e, z, head, sweep }: { e: Entity; z: number; head: number; sweep: boolean }) {
  const ring = (i: number) => {
    const r = cellRect(e, i);
    return pathOf(tile(r.x, r.y, r.w, r.d, 0.05, z));
  };
  const props = { fill: "none", stroke: HIT, strokeWidth: 2.5, vectorEffect: "non-scaling-stroke" as const };
  if (!sweep || head <= 0) return <path d={ring(head)} {...props} data-head={head} />;
  const values = Array.from({ length: head + 1 }, (_, i) => ring(i)).join(";");
  return (
    <path d={ring(head)} {...props} data-head={head}>
      <animate attributeName="d" values={values} calcMode="discrete" dur={`${(head + 2) * STEP_S}s`} repeatCount="indefinite" />
    </path>
  );
}

export function CellsShape({ e, faces, view, still, halo }: { e: Entity; faces: Faces; view?: CellView; still: boolean; halo: React.ReactNode }) {
  const s = sizeOf(e);
  const [x, y] = e.at;
  const total = Math.max(1, e.cells ?? 6);
  const n = Math.min(total, view?.n ?? total);
  const z = s.h;
  const has = (list: number[] | undefined, i: number) => !!list?.includes(i);
  return (
    <g>
      {halo}
      <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
      <Block x={x} y={y} w={s.w} d={s.d} h={s.h} faces={faces} chamfer={0.04} />
      {Array.from({ length: total }, (_, i) => {
        const r = cellRect(e, i);
        const d = pathOf(tile(r.x, r.y, r.w, r.d, 0, z));
        const filled = i < n;
        const stale = has(view?.stale, i), bad = has(view?.bad, i), lit = has(view?.lit, i);
        const text = filled ? view?.text?.[i] : undefined;
        if (!filled) return <path key={i} d={d} fill="none" stroke={INK} strokeWidth={0.8} strokeDasharray="3 3" opacity={0.35} vectorEffect="non-scaling-stroke" data-cell="empty" />;
        // A bit array: set bits (lit) are solid ink, clear bits are bare cells.
        const fill = e.variant === "bits" ? (lit ? INK : "#fff") : bad ? BAD : lit ? HIT : stale ? faces.left : "#fff";
        const op = e.variant === "bits" ? (lit ? 0.75 : 0.9) : bad || lit ? 0.3 : stale ? 0.6 : 0.9;
        return (
          <g key={i} opacity={stale ? 0.55 : 1} data-cell={bad ? "bad" : lit ? "lit" : stale ? "stale" : "full"}>
            <path d={d} fill={fill} fillOpacity={op} stroke={INK} strokeWidth={0.8} strokeOpacity={0.45} vectorEffect="non-scaling-stroke" />
            {text && (
              <g transform={topFaceMatrix(r.x + r.w / 2, r.y + r.d / 2, z, Math.min(r.w, r.d))}>
                <text x={12} y={12} textAnchor="middle" dominantBaseline="central" fontSize={cellFont(text)} fontWeight={600} fill={bad ? BAD : INK} textDecoration={stale ? "line-through" : undefined}>
                  {text}
                </text>
              </g>
            )}
          </g>
        );
      })}
      {view?.head !== undefined && <Head e={e} z={z} head={Math.min(view.head, total - 1)} sweep={!still && !view.jump} />}
    </g>
  );
}
