// One entity drawn by kind. Sizes come from geometry.ts; faces from the entity's category tone.
import { ComponentIcon } from "@/src/scenario/componentMeta";
import type { ComponentType } from "@/src/contracts/components";
import { sizeOf, SLAB_H, MAX_SLABS, toneOf } from "../geometry";
import { pathOf, project, tile, topFaceMatrix } from "../iso";
import { INK, TONES } from "../tones";
import type { Entity } from "../types";
import { Block, Footprint, STROKE } from "./block";
import { Cylinder } from "./cylinder";
import { Author, Crowd, Followers } from "./people";

function Icon({ type, cx, cy, z, size }: { type: ComponentType; cx: number; cy: number; z: number; size: number }) {
  return (
    <g transform={topFaceMatrix(cx, cy, z, size)} style={{ color: INK }} opacity={0.8}>
      <ComponentIcon type={type} size={24} />
    </g>
  );
}

export function EntityShape({ e, ghost, pawns, staticFill }: { e: Entity; ghost: boolean; pawns: number; staticFill: boolean }) {
  const s = sizeOf(e);
  const faces = TONES[toneOf(e)];
  const [x, y] = e.at;
  const cx = x + s.w / 2, cy = y + s.d / 2;
  if (ghost) return <Block x={x} y={y} w={s.w} d={s.d} h={s.h} faces={faces} ghost />;

  switch (e.kind) {
    case "crowd":
      return <Crowd x={x} y={y} w={s.w} d={s.d} count={pawns} faces={faces} />;
    case "author":
      return <Author x={x} y={y} w={s.w} d={s.d} faces={faces} celebrity={e.variant === "celebrity"} />;
    case "followers":
      return <><Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} /><Followers x={x} y={y} faces={faces} staticFill={staticFill} /></>;
    case "queue": {
      // An open lane on the floor with queued message blocks lined up along it.
      const count = 4;
      const slotW = 0.48, slotD = 0.52, slotH = 0.22;
      const startX = x + 0.35;
      const step = (s.w - 0.7 - slotW) / (count - 1);
      const sy = y + (s.d - slotD) / 2;
      return (
        <g>
          <path d={pathOf(tile(x, y, s.w, s.d))} fill={faces.floor} stroke={INK} strokeWidth={1.25} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
          {Array.from({ length: count }, (_, k) => (
            <Block key={k} x={startX + k * step} y={sy} w={slotW} d={slotD} h={slotH} faces={faces} chamfer={0.04} />
          ))}
        </g>
      );
    }
    case "database": {
      const shards = Math.min(8, e.shards ?? 1);
      if (shards <= 1) {
        return (
          <g>
            <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
            <Cylinder cx={cx} cy={cy} r={0.95} h={s.h} faces={faces} />
            <Icon type="database" cx={cx} cy={cy} z={s.h} size={1.1} />
          </g>
        );
      }
      const cols = Math.min(4, shards), rows = Math.ceil(shards / cols);
      const spots: [number, number][] = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols && spots.length < shards; i++) spots.push([x + 0.45 + i * ((s.w - 0.9) / Math.max(1, cols - 1)), y + 0.5 + j * ((s.d - 1) / Math.max(1, rows - 1))]);
      spots.sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
      return (
        <g>
          <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
          <Block x={x} y={y} w={s.w} d={s.d} h={0.14} faces={faces} chamfer={0} />
          {spots.map(([px, py], i) => <Cylinder key={i} cx={px} cy={py} r={0.36} h={s.h - 0.14} z0={0.14} faces={faces} />)}
        </g>
      );
    }
    case "app_server": {
      const n = Math.min(MAX_SLABS, Math.max(1, e.instances ?? 1));
      return (
        <g>
          <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
          {Array.from({ length: n }, (_, k) => <Block key={k} x={x} y={y} w={s.w} d={s.d} h={SLAB_H - 0.04} z0={k * SLAB_H} faces={faces} chamfer={0.08} />)}
          <Icon type="app_server" cx={cx} cy={cy} z={n * SLAB_H - 0.04} size={1.2} />
        </g>
      );
    }
    case "client": {
      const [sx, sy] = [x + 0.25, y + 0.2];
      return (
        <g>
          <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
          <Block x={x} y={y} w={s.w} d={s.d} h={0.25} faces={faces} chamfer={0.05} />
          <Block x={sx} y={sy} w={s.w - 0.5} d={0.18} h={s.h - 0.25} z0={0.25} faces={{ ...faces, top: "#e6edfb", left: "#dbe5fa", right: "#cdd9f3" }} chamfer={0.04} />
        </g>
      );
    }
    case "cache": {
      const slots = e.variant === "timelines";
      return (
        <g>
          <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
          <Block x={x} y={y} w={s.w} d={s.d} h={s.h} faces={faces}>
            {slots && [0.3, 0.55, 0.8].map((k) => {
              // List slots on the right (+x) face.
              const a = project(x + s.w, y + 0.3, s.h * k), b = project(x + s.w, y + s.d - 0.3, s.h * k);
              return <path key={k} d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`} {...STROKE} strokeWidth={1} opacity={0.55} />;
            })}
          </Block>
          <Icon type="cache" cx={cx} cy={cy} z={s.h} size={1.2} />
        </g>
      );
    }
    case "llm_call": {
      const [nx, ny] = project(cx, y + 0.35, s.h);
      return (
        <g>
          <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
          <Block x={x} y={y} w={s.w} d={s.d} h={s.h} faces={faces} />
          <path d={`M${nx - 8} ${ny}l8 -7l8 7`} fill={faces.top} {...STROKE} />
          <Icon type="llm_call" cx={cx} cy={cy} z={s.h} size={1.2} />
        </g>
      );
    }
    case "load_balancer":
      return (
        <g>
          <Footprint x={x} y={y} w={s.w} d={s.d} faces={faces} />
          <Block x={x} y={y} w={s.w} d={s.d} h={s.h} faces={faces} />
          <Icon type="load_balancer" cx={cx} cy={cy} z={s.h} size={1.3} />
        </g>
      );
  }
}
