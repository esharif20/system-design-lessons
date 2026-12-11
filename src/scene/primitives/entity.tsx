// One entity drawn by kind. Sizes come from geometry.ts; faces from the entity's category tone.
import { ComponentIcon } from "@/src/scenario/componentMeta";
import type { ComponentType } from "@/src/contracts/components";
import { sizeOf, SLAB_H, MAX_SLABS, toneOf } from "../geometry";
import { pathOf, project, tile, topFaceMatrix } from "../iso";
import { BAD, FAULT_FACES, INK, TONES } from "../tones";
import type { CellView, Entity, FleetView, Scan } from "../types";
import { CellsShape } from "./cells";
import { Block, Footprint, STROKE } from "./block";
import { Cylinder } from "./cylinder";
import { ModelShape } from "./model";
import { Author, Crowd, Followers } from "./people";
import { FleetGrid } from "./fleet";

export const QUEUE_SLOTS = 5;

function Icon({ type, cx, cy, z, size, opacity = 0.8 }: { type: ComponentType; cx: number; cy: number; z: number; size: number; opacity?: number }) {
  return (
    <g transform={topFaceMatrix(cx, cy, z, size)} style={{ color: INK }} opacity={opacity}>
      <ComponentIcon type={type} size={24} />
    </g>
  );
}

// Crisp top-face glyphs for conceptual roles not covered by the 6 base component icons.
function VariantGlyph({ variant, cx, cy, z, size, opacity = 0.85 }: { variant: "search" | "worker" | "monitor" | "router"; cx: number; cy: number; z: number; size: number; opacity?: number }) {
  return (
    <g transform={topFaceMatrix(cx, cy, z, size)} fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" opacity={opacity}>
      {variant === "search" && (
        <>
          <circle cx={10.5} cy={10.5} r={5.5} />
          <path d="M14.8 14.8L20 20" />
          <path d="M8 10.5h5M8 13.5h3" strokeWidth={1.6} opacity={0.7} />
        </>
      )}
      {variant === "worker" && (
        <>
          <circle cx={12} cy={12} r={4} />
          <path d="M12 4v2.5M12 17.5V20M4 12h2.5M17.5 12H20M6.3 6.3l1.8 1.8M15.9 15.9l1.8 1.8M17.7 6.3l-1.8 1.8M8.1 15.9l-1.8 1.8" />
        </>
      )}
      {variant === "monitor" && (
        <>
          <rect x={3.5} y={4.5} width={17} height={15} rx={2.5} strokeWidth={1.8} />
          <path d="M6 13.5h3l2-5 2.5 8 1.8-3H18" />
        </>
      )}
      {variant === "router" && (
        <>
          <path d="M4 12h6" />
          <path d="M10 12l7-5.5M10 12l7 5.5" />
          <path d="M14.5 5.5H18V9M14.5 18.5H18V15" />
        </>
      )}
    </g>
  );
}

function FaultMark({ cx, cy, z }: { cx: number; cy: number; z: number }) {
  const [px, py] = project(cx, cy, z);
  return (
    <g transform={`translate(${px.toFixed(1)} ${py.toFixed(1)})`}>
      <circle r={6.5} fill="#fff" stroke={BAD} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      <path d="M-3 -3L3 3M3 -3L-3 3" stroke={BAD} strokeWidth={2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </g>
  );
}

export function EntityShape({
  e,
  ghost,
  down = false,
  highlight = false,
  pawns,
  queueFill = 3,
  staticFill,
  rows,
  scan,
  cells,
  fleet,
}: {
  e: Entity;
  ghost: boolean;
  down?: boolean;
  highlight?: boolean;
  pawns: number;
  queueFill?: number;
  staticFill: boolean;
  rows?: number;
  scan?: Scan;
  cells?: CellView;
  fleet?: FleetView;
}) {
  const s = sizeOf(e);
  const k = e.scale ?? 1;
  const faces = down ? FAULT_FACES : TONES[toneOf(e)];
  const [x, y] = e.at;
  const cx = x + s.w / 2, cy = y + s.d / 2;
  const iconOp = down ? 0.35 : 0.82;
  const halo = highlight ? (
    <path d={pathOf(tile(x, y, s.w, s.d, 0.38))} fill="none" stroke="#2563eb" strokeWidth={1.75} strokeDasharray="5 3" opacity={0.75} vectorEffect="non-scaling-stroke" />
  ) : null;

  if (ghost) return <Block x={x} y={y} w={s.w} d={s.d} h={s.h} faces={faces} ghost />;

  switch (e.kind) {
    case "table":
    case "document":
    case "vertex":
    case "code":
    case "layer":
      return <ModelShape e={e} faces={faces} rows={rows} scan={scan} still={staticFill} halo={halo} />;
    case "cells":
      return <CellsShape e={e} faces={faces} view={cells} still={staticFill} halo={halo} />;
    case "crowd":
      return <g>{halo}<Crowd x={x} y={y} w={s.w} d={s.d} count={pawns} faces={faces} /></g>;
    case "author":
      return <g>{halo}<Author x={x} y={y} w={s.w} d={s.d} faces={faces} celebrity={e.variant === "celebrity"} /></g>;
    case "followers":
      return <g>{halo}<Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} /><Followers x={x} y={y} faces={faces} staticFill={staticFill} /></g>;
    case "queue": {
      // A solid-walled channel with 5 visible slots that fill from the tail as messages arrive.
      const padX = 0.22 * k;
      const wallD = 0.14 * k;
      const slotGap = 0.1 * k;
      const slotW = (s.w - padX * 2 - slotGap * (QUEUE_SLOTS - 1)) / QUEUE_SLOTS;
      const slotD = s.d - wallD * 2 - 0.12 * k;
      const slotY = y + wallD + 0.06 * k;
      const filled = Math.max(0, Math.min(QUEUE_SLOTS, queueFill));
      const msgFaces = TONES.storage;
      return (
        <g>
          {halo}
          {/* Solid channel base slab */}
          <Block x={x} y={y} w={s.w} d={s.d} h={0.12 * k} faces={faces} chamfer={0.03} />
          {/* Back wall (-y edge) */}
          <Block x={x} y={y} w={s.w} d={wallD} h={0.22 * k} z0={0.12 * k} faces={faces} chamfer={0.02} />
          {/* Slot dividers on the channel floor */}
          {Array.from({ length: QUEUE_SLOTS }, (_, idx) => {
            const sx = x + padX + idx * (slotW + slotGap);
            const active = idx >= QUEUE_SLOTS - filled; // head sits on the right (+x), tail fills from the left
            return (
              <g key={idx}>
                <path d={pathOf(tile(sx, slotY, slotW, slotD, 0, 0.125 * k))} fill="none" stroke={INK} strokeWidth={0.85} opacity={0.25} vectorEffect="non-scaling-stroke" />
                <g data-qslot={idx} visibility={active ? "visible" : "hidden"}>
                  <Block x={sx + 0.03 * k} y={slotY + 0.03 * k} w={slotW - 0.06 * k} d={slotD - 0.06 * k} h={0.2 * k} z0={0.125 * k} faces={msgFaces} chamfer={0.03} />
                </g>
              </g>
            );
          })}
          {/* Front wall (+y edge) drawn last so messages sit visibly inside the trough */}
          <Block x={x} y={y + s.d - wallD} w={s.w} d={wallD} h={0.22 * k} z0={0.12 * k} faces={faces} chamfer={0.02} />
        </g>
      );
    }
    case "database": {
      if (e.variant === "fleet") return <FleetGrid x={x} y={y} w={s.w} d={s.d} h={s.h} faces={faces} still={staticFill} fleet={fleet} />;
      const shards = Math.min(8, e.shards ?? 1);
      if (shards <= 1) {
        return (
          <g>
            {halo}
            <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
            <Cylinder cx={cx} cy={cy} r={0.95 * k} h={s.h} faces={faces} />
            {e.variant === "search" ? (
              <VariantGlyph variant="search" cx={cx} cy={cy} z={s.h} size={1.15 * k} opacity={iconOp} />
            ) : (
              <Icon type="database" cx={cx} cy={cy} z={s.h} size={1.1 * k} opacity={iconOp} />
            )}
            {down && <FaultMark cx={cx} cy={cy} z={s.h} />}
          </g>
        );
      }
      const cols = Math.min(4, shards), rows = Math.ceil(shards / cols);
      const spots: [number, number][] = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols && spots.length < shards; i++) spots.push([x + 0.45 * k + i * ((s.w - 0.9 * k) / Math.max(1, cols - 1)), y + 0.5 * k + j * ((s.d - 1 * k) / Math.max(1, rows - 1))]);
      spots.sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
      return (
        <g>
          {halo}
          <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
          <Block x={x} y={y} w={s.w} d={s.d} h={0.14 * k} faces={faces} chamfer={0} />
          {spots.map(([px, py], i) => {
            const isFault = down || e.faultedShard === i;
            return (
              <g key={i}>
                <Cylinder cx={px} cy={py} r={0.36 * k} h={s.h - 0.14 * k} z0={0.14 * k} faces={isFault ? FAULT_FACES : faces} />
                {e.faultedShard === i && <FaultMark cx={px} cy={py} z={s.h} />}
              </g>
            );
          })}
        </g>
      );
    }
    case "app_server": {
      const n = Math.min(MAX_SLABS, Math.max(1, e.instances ?? 1));
      const topZ = (n * SLAB_H - 0.04) * k;
      return (
        <g>
          {halo}
          <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
          {Array.from({ length: n }, (_, idx) => (
            <Block key={idx} x={x} y={y} w={s.w} d={s.d} h={(SLAB_H - 0.04) * k} z0={idx * SLAB_H * k} faces={faces} chamfer={0.08 * k} />
          ))}
          {e.variant === "worker" || e.variant === "monitor" ? (
            <VariantGlyph variant={e.variant} cx={cx} cy={cy} z={topZ} size={1.2 * k} opacity={iconOp} />
          ) : (
            <Icon type="app_server" cx={cx} cy={cy} z={topZ} size={1.2 * k} opacity={iconOp} />
          )}
          {down && <FaultMark cx={cx} cy={cy} z={topZ} />}
        </g>
      );
    }
    case "client": {
      const [sx, sy] = [x + 0.25 * k, y + 0.2 * k];
      return (
        <g>
          {halo}
          <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
          <Block x={x} y={y} w={s.w} d={s.d} h={0.25 * k} faces={faces} chamfer={0.05 * k} />
          <Block x={sx} y={sy} w={s.w - 0.5 * k} d={0.18 * k} h={s.h - 0.25 * k} z0={0.25 * k} faces={{ ...faces, top: "#e6edfb", left: "#dbe5fa", right: "#cdd9f3" }} chamfer={0.04 * k} />
        </g>
      );
    }
    case "cache": {
      if (e.variant === "timelines") {
        // Merged Timeline caches block: a cache chassis whose top face holds the 4×3 grid of follower inboxes.
        const baseH = 0.42 * k;
        return (
          <g>
            {halo}
            <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
            <Block x={x} y={y} w={s.w} d={s.d} h={baseH} faces={faces} chamfer={0.08 * k} />
            <Followers x={x} y={y} z0={baseH} faces={faces} staticFill={staticFill} />
            {down && <FaultMark cx={cx} cy={cy} z={s.h} />}
          </g>
        );
      }
      return (
        <g>
          {halo}
          <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
          <Block x={x} y={y} w={s.w} d={s.d} h={s.h} faces={faces} />
          <Icon type="cache" cx={cx} cy={cy} z={s.h} size={1.2 * k} opacity={iconOp} />
          {down && <FaultMark cx={cx} cy={cy} z={s.h} />}
        </g>
      );
    }
    case "llm_call": {
      const [nx, ny] = project(cx, y + 0.35 * k, s.h);
      return (
        <g>
          {halo}
          <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
          <Block x={x} y={y} w={s.w} d={s.d} h={s.h} faces={faces} />
          <path d={`M${nx - 8} ${ny}l8 -7l8 7`} fill={faces.top} {...STROKE} />
          <Icon type="llm_call" cx={cx} cy={cy} z={s.h} size={1.2 * k} opacity={iconOp} />
          {down && <FaultMark cx={cx} cy={cy} z={s.h} />}
        </g>
      );
    }
    case "load_balancer":
      return (
        <g>
          {halo}
          <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
          <Block x={x} y={y} w={s.w} d={s.d} h={s.h} faces={faces} />
          {e.variant === "router" ? (
            <VariantGlyph variant="router" cx={cx} cy={cy} z={s.h} size={1.3 * k} opacity={iconOp} />
          ) : (
            <Icon type="load_balancer" cx={cx} cy={cy} z={s.h} size={1.3 * k} opacity={iconOp} />
          )}
          {down && <FaultMark cx={cx} cy={cy} z={s.h} />}
        </g>
      );
  }
}
