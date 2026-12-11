// Data-model blocks (chapter 2): a table, a JSON document, a graph vertex, a query card and a layer.
// Everything is drawn on the top face of a low block, so the floor, links and labels treat these
// like any other entity. Rows run along the block's x axis and stack along y.
import { project, pathOf, tile, topFaceMatrix } from "../iso";
import { sizeOf, VERTEX_R } from "../geometry";
import { INK, OP_COLOUR, type Faces } from "../tones";
import type { Entity, Scan } from "../types";
import { Block, Footprint } from "./block";
import { Cylinder } from "./cylinder";

const LINE = { stroke: INK, strokeLinecap: "round" as const, vectorEffect: "non-scaling-stroke" as const };
const HIT = OP_COLOUR.read;
const STEP_S = 0.55; // seconds the loop cursor rests on each row

// Line lengths for document and code rows, as fractions of the usable width: fixed, so a block
// looks the same on every render.
const DOC_INDENT = [0, 1, 1, 2, 2, 1, 2, 2, 1, 0];
const CODE_LEN = [0.85, 0.6, 0.72, 0.45, 0.66, 0.38, 0.8, 0.5];

function seg(x0: number, y0: number, x1: number, y1: number, z: number): string {
  const [ax, ay] = project(x0, y0, z), [bx, by] = project(x1, y1, z);
  return `M${ax.toFixed(1)} ${ay.toFixed(1)}L${bx.toFixed(1)} ${by.toFixed(1)}`;
}

// A cursor band that steps through `rows` strips: discrete SMIL translate, one row per STEP_S. When
// motion is reduced it rests on the last matching row (where the loop found its last result).
function Cursor({ x, y, w, rowD, rows, z, match, still }: { x: number; y: number; w: number; rowD: number; rows: number; z: number; match: number[]; still: boolean }) {
  const [dx, dy] = [-rowD * 28, rowD * 14]; // project(0, rowD) - project(0, 0)
  const band = pathOf(tile(x, y, w, rowD, -0.02, z));
  if (still) {
    const k = match.length ? match[match.length - 1] : 0;
    return <path d={band} transform={`translate(${(dx * k).toFixed(1)} ${(dy * k).toFixed(1)})`} fill="none" stroke={HIT} strokeWidth={2} vectorEffect="non-scaling-stroke" />;
  }
  const values = Array.from({ length: rows }, (_, k) => `${(dx * k).toFixed(1)} ${(dy * k).toFixed(1)}`).join(";");
  return (
    <path d={band} fill="none" stroke={HIT} strokeWidth={2} vectorEffect="non-scaling-stroke" data-cursor>
      <animateTransform attributeName="transform" type="translate" values={values} calcMode="discrete" dur={`${rows * STEP_S}s`} repeatCount="indefinite" />
    </path>
  );
}

// Where a table's column rules fall, as fractions of its width: two columns keep the narrow key column
// of the first design; more columns share the width evenly, so (S, P, O) reads as three.
export function colRules(cols = 2): number[] {
  const n = Math.max(2, Math.min(5, cols));
  return n === 2 ? [0.34] : Array.from({ length: n - 1 }, (_, i) => (i + 1) / n);
}

function Rows({ e, faces, rows, scan, still, kind }: { e: Entity; faces: Faces; rows: number; scan?: Scan; still: boolean; kind: "table" | "code" }) {
  const s = sizeOf(e);
  const k = e.scale ?? 1;
  const [x, y] = e.at;
  const pad = 0.16 * k;
  const head = kind === "table" ? 0.36 * k : 0;
  const z = s.h;
  const rowD = (s.d - pad * 2 - head) / Math.max(1, rows);
  const y0 = y + pad + head;
  const iw = s.w - pad * 2;
  return (
    <g>
      {kind === "table" && <path d={pathOf(tile(x + pad, y + pad, iw, head - 0.06 * k, 0, z))} fill={faces.left} stroke="none" />}
      {Array.from({ length: rows }, (_, r) => {
        const ry = y0 + r * rowD;
        const lit = scan?.match.includes(r);
        return (
          <g key={r}>
            {lit && <path d={pathOf(tile(x + pad, ry + 0.04 * k, iw, rowD - 0.08 * k, 0, z))} fill={HIT} opacity={0.28} data-match={r} />}
            {kind === "table" ? (
              <path d={seg(x + pad, ry, x + s.w - pad, ry, z)} {...LINE} strokeWidth={0.8} opacity={0.35} />
            ) : (
              <path d={seg(x + pad + 0.2 * k, ry + rowD / 2, x + pad + 0.2 * k + (iw - 0.3 * k) * CODE_LEN[r % CODE_LEN.length], ry + rowD / 2, z)} {...LINE} strokeWidth={2.2} opacity={0.5} />
            )}
          </g>
        );
      })}
      {kind === "table" && colRules(e.cols).map((t) => <path key={t} d={seg(x + pad + iw * t, y + pad, x + pad + iw * t, y + s.d - pad, z)} {...LINE} strokeWidth={0.8} opacity={0.35} />)}
      {scan?.mode === "loop" && <Cursor x={x + pad} y={y0} w={iw} rowD={rowD} rows={rows} z={z} match={scan.match} still={still} />}
    </g>
  );
}

// A document's lines; a scan lights its matched lines and runs a cursor down every line, so a read
// or rewrite of the whole document shows as touching all of it.
function DocLines({ e, rows, scan, still }: { e: Entity; rows: number; scan?: Scan; still: boolean }) {
  const s = sizeOf(e);
  const k = e.scale ?? 1;
  const [x, y] = e.at;
  const pad = 0.22 * k;
  const rowD = (s.d - pad * 2) / Math.max(rows, 4);
  return (
    <g>
      {/* The braces: a rule down the left edge, ticked at both ends. */}
      <path d={seg(x + pad, y + pad, x + pad, y + pad + rowD * rows, s.h)} {...LINE} strokeWidth={1.6} opacity={0.55} />
      {/* Nesting: a bracket down the left of each run of indented lines, so an array inside the
          document reads as a block within it. */}
      {Array.from({ length: rows }, (_, r) => {
        const lvl = DOC_INDENT[r % DOC_INDENT.length];
        if (lvl < 1) return null;
        const bx = x + pad + 0.18 * k + (lvl - 1) * 0.28 * k + 0.1 * k;
        return <path key={`b${r}`} d={seg(bx, y + pad + rowD * r + 0.04 * k, bx, y + pad + rowD * (r + 1) - 0.04 * k, s.h)} {...LINE} strokeWidth={1.4} opacity={0.45} />;
      })}
      {Array.from({ length: rows }, (_, r) => {
        const ind = DOC_INDENT[r % DOC_INDENT.length] * 0.28 * k;
        const ry = y + pad + rowD * (r + 0.5);
        const x0 = x + pad + 0.18 * k + ind;
        const x1 = x0 + (s.w - pad * 2 - 0.2 * k - ind) * (r % 3 === 0 ? 0.55 : 0.8);
        return (
          <g key={r}>
            {scan?.match.includes(r) && <path d={pathOf(tile(x + pad, y + pad + rowD * r + 0.03 * k, s.w - pad * 2, rowD - 0.06 * k, 0, s.h))} fill={HIT} opacity={0.35} data-match={r} />}
            <path d={seg(x0, ry, x1, ry, s.h)} {...LINE} strokeWidth={2} opacity={r % 3 === 0 ? 0.6 : 0.4} />
          </g>
        );
      })}
      {scan?.mode === "loop" && <Cursor x={x + pad} y={y + pad} w={s.w - pad * 2} rowD={rowD} rows={rows} z={s.h} match={scan.match} still={still} />}
    </g>
  );
}

function VertexGlyph({ variant, cx, cy, z, size }: { variant?: Entity["variant"]; cx: number; cy: number; z: number; size: number }) {
  return (
    <g transform={topFaceMatrix(cx, cy, z, size)} fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" opacity={0.8}>
      {variant === "person" ? (
        <>
          <circle cx={12} cy={9} r={3.6} />
          <path d="M5.5 19.5c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5" />
        </>
      ) : variant === "place" ? (
        <>
          <path d="M12 20s-5.5-5.4-5.5-9.5a5.5 5.5 0 0 1 11 0C17.5 14.6 12 20 12 20z" />
          <circle cx={12} cy={10.5} r={1.8} />
        </>
      ) : variant === "graph" ? (
        // A graph store: four vertices and the edges between them, not one lone node.
        <>
          <path d="M6.5 7.5L17.5 6.5M6.5 7.5L7 17.5M17.5 6.5L17 17M7 17.5L17 17M6.5 7.5L17 17" />
          {[[6.5, 7.5], [17.5, 6.5], [7, 17.5], [17, 17]].map(([gx, gy]) => <circle key={`${gx}`} cx={gx} cy={gy} r={2.4} fill={INK} fillOpacity={0.12} />)}
        </>
      ) : variant === "tree" ? (
        // A balanced tree kept in memory (a memtable): a root over two children over four leaves.
        <>
          <path d="M12 6L7 12M12 6L17 12M7 12L4.5 18M7 12L9.5 18M17 12L14.5 18M17 12L19.5 18" />
          {[[12, 6], [7, 12], [17, 12], [4.5, 18], [9.5, 18], [14.5, 18], [19.5, 18]].map(([gx, gy]) => <circle key={`${gx},${gy}`} cx={gx} cy={gy} r={1.6} fill={INK} fillOpacity={0.15} />)}
        </>
      ) : (
        <circle cx={12} cy={12} r={3} />
      )}
    </g>
  );
}

export function ModelShape({ e, faces, rows, scan, still, halo }: { e: Entity; faces: Faces; rows?: number; scan?: Scan; still: boolean; halo: React.ReactNode }) {
  const s = sizeOf(e);
  const k = e.scale ?? 1;
  const [x, y] = e.at;
  const n = Math.max(1, Math.min(8, rows ?? e.rows ?? 4));
  switch (e.kind) {
    case "table":
    case "code":
      return (
        <g>
          {halo}
          <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
          <Block x={x} y={y} w={s.w} d={s.d} h={s.h} faces={faces} chamfer={0.05 * k} />
          <Rows e={e} faces={faces} rows={n} scan={scan} still={still} kind={e.kind} />
        </g>
      );
    case "document":
      return (
        <g>
          {halo}
          <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
          <Block x={x} y={y} w={s.w} d={s.d} h={s.h} faces={faces} chamfer={0.06 * k} />
          <DocLines e={e} rows={n} scan={scan} still={still} />
        </g>
      );
    case "vertex": {
      const cx = x + s.w / 2, cy = y + s.d / 2;
      return (
        <g>
          {halo}
          <Cylinder cx={cx} cy={cy} r={VERTEX_R * k} h={s.h} faces={faces} />
          <VertexGlyph variant={e.variant} cx={cx} cy={cy} z={s.h} size={(e.variant === "graph" || e.variant === "tree" ? 1.3 : 0.95) * k} />
        </g>
      );
    }
    case "layer": {
      // A floor in the stack of models: a thin slab ruled into a light grid.
      const cells = 4;
      return (
        <g>
          {halo}
          <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
          <Block x={x} y={y} w={s.w} d={s.d} h={s.h} faces={faces} chamfer={0.04} />
          {Array.from({ length: cells - 1 }, (_, i) => {
            const t = (i + 1) / cells;
            return (
              <g key={i} opacity={0.22}>
                <path d={seg(x + s.w * t, y + 0.12, x + s.w * t, y + s.d - 0.12, s.h)} {...LINE} strokeWidth={0.8} />
                <path d={seg(x + 0.12, y + s.d * t, x + s.w - 0.12, y + s.d * t, s.h)} {...LINE} strokeWidth={0.8} />
              </g>
            );
          })}
        </g>
      );
    }
    default:
      return null;
  }
}
