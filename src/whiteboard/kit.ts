// The component kit: one hand-drawn Excalidraw shape per component type, built as a group of
// skeletons (outline, marks, label). The outline carries customData.sdm, so arrows bind to it and
// canvasToGraph reads it; every other piece carries customData.sdmPart and is skipped quietly.
// Marks are `line` elements because Excalidraw lets arrows bind to rectangles, diamonds and
// ellipses but not to lines, so an arrow can only ever land on the outline.
import { PROFILES, type ComponentType } from "@/src/contracts/components";

export type Skeleton = Record<string, unknown> & { id: string; type: string };

export const TYPE_LABEL: Record<ComponentType, string> = {
  client: "Client",
  load_balancer: "Load balancer",
  app_server: "App server",
  cache: "Cache",
  database: "Database",
  queue: "Queue",
  llm_call: "LLM call",
};

// A new component gets a real profile, never "generic" (no cost), so a running database is never 0.0p.
export const DEFAULT_PROFILE: Record<ComponentType, (typeof PROFILES)[ComponentType][number]> = {
  client: "browser",
  load_balancer: "nginx",
  app_server: "node",
  cache: "redis",
  database: "postgres",
  queue: "kafka",
  llm_call: "claude_haiku",
};

// One tone per category, matching the scene kit (spec section 5): neutral, compute, memory, storage, async, model.
const TONE = {
  neutral: { body: "#e8ecf3", light: "#f4f6fa", dark: "#c3ccdb" },
  compute: { body: "#cfe2fb", light: "#e6f0fd", dark: "#9fc3f3" },
  memory: { body: "#c4ebe4", light: "#e1f6f2", dark: "#8fd4c8" },
  storage: { body: "#ddd0f3", light: "#efe8fa", dark: "#bba6e3" },
  async: { body: "#f6e9b0", light: "#fbf4d4", dark: "#e5cf74" },
  model: { body: "#f6cfe3", light: "#fbe6f1", dark: "#e8a2c6" },
} as const;
export const TYPE_TONE: Record<ComponentType, keyof typeof TONE> = {
  client: "neutral",
  load_balancer: "compute",
  app_server: "compute",
  cache: "memory",
  database: "storage",
  queue: "async",
  llm_call: "model",
};

const INK = "#14181f";
const BOLT = "#ffd43b";
export const SIZE: Record<ComponentType, { w: number; h: number }> = {
  client: { w: 168, h: 94 },
  load_balancer: { w: 184, h: 112 },
  app_server: { w: 176, h: 96 },
  cache: { w: 168, h: 96 },
  database: { w: 150, h: 104 },
  queue: { w: 176, h: 84 },
  llm_call: { w: 168, h: 104 },
};

type Pt = [number, number];
type Draft = Skeleton & { main?: true };

const base = { roughness: 1, strokeColor: INK, strokeWidth: 1.5, opacity: 100, fillStyle: "solid", strokeStyle: "solid" } as const;

// A closed or open line from absolute points (relative to the group origin).
function line(pts: Pt[], o: { fill?: string; stroke?: string; width?: number } = {}): Draft {
  const [x0, y0] = pts[0];
  const closed = o.fill !== undefined;
  const pp = closed ? [...pts, pts[0]] : pts;
  return {
    ...base,
    id: "",
    type: "line",
    x: x0,
    y: y0,
    points: pp.map(([x, y]) => [x - x0, y - y0]),
    backgroundColor: o.fill ?? "transparent",
    strokeColor: o.stroke ?? INK,
    strokeWidth: o.width ?? 1.5,
    roundness: null,
  };
}
const rectPts = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const ellipsePts = (cx: number, cy: number, rx: number, ry: number, n = 22): Pt[] =>
  Array.from({ length: n }, (_, i) => [cx + rx * Math.cos((i / n) * 2 * Math.PI), cy + ry * Math.sin((i / n) * 2 * Math.PI)] as Pt);

function main(type: "rectangle" | "diamond", x: number, y: number, w: number, h: number, fill: string, o: { transparent?: boolean; vertical?: "middle" | "bottom" } = {}): Draft {
  return {
    ...base,
    id: "",
    main: true,
    type,
    x,
    y,
    width: w,
    height: h,
    // Excalidraw hit-tests only the edge of a shape with a fully transparent fill, so an arrow could not
    // land on the middle of the cylinder. One part in 255 of white is invisible but counts as filled.
    backgroundColor: o.transparent ? "#ffffff01" : fill,
    strokeColor: o.transparent ? "transparent" : INK,
    roundness: type === "rectangle" && !o.transparent ? { type: 3 } : null,
    vertical: o.vertical ?? "middle",
  } as Draft;
}

function draft(type: ComponentType): Draft[] {
  const t = TONE[TYPE_TONE[type]];
  switch (type) {
    case "client": // a laptop: screen and base
      return [line([[0, 80], [168, 80], [152, 94], [16, 94]], { fill: t.dark }), main("rectangle", 22, 0, 124, 72, t.body)];
    case "app_server": // stacked units; two ghost slabs peek out behind the front one
      return [
        line(rectPts(16, 0, 160, 80), { fill: t.light }),
        line(rectPts(8, 8, 160, 80), { fill: t.dark }),
        main("rectangle", 0, 16, 160, 80, t.body),
        line([[140, 32], [140.1, 32]], { width: 6 }),
        line([[140, 48], [140.1, 48]], { width: 6 }),
      ];
    case "load_balancer": // a diamond: one road in, several out
      return [main("diamond", 0, 0, 184, 112, t.body)];
    case "cache": // a box with a lightning mark
      return [main("rectangle", 0, 14, 160, 82, t.body), line([[148, 0], [128, 28], [142, 28], [134, 54], [160, 20], [145, 20]], { fill: BOLT })];
    case "database": // a cylinder: lower cap, body, sides, top cap, then the invisible outline for the label
      return [
        line(ellipsePts(75, 90, 75, 14), { fill: t.body }),
        line(rectPts(0, 14, 150, 76), { fill: t.body, stroke: "transparent" }),
        line([[0, 14], [0, 90]]),
        line([[150, 14], [150, 90]]),
        line(ellipsePts(75, 14, 75, 14), { fill: t.light }),
        main("rectangle", 0, 0, 150, 104, t.body, { transparent: true }),
      ];
    case "queue": // a row of slots, the first few holding messages
      return [
        main("rectangle", 0, 0, 176, 84, t.body, { vertical: "bottom" }),
        ...[0, 1, 2, 3, 4].map((i) => line(rectPts(14 + i * 32, 12, 22, 22), { fill: i < 3 ? t.dark : "#ffffff" })),
      ];
    case "llm_call": // a chip: body and pins
      return [
        ...[40, 72, 104, 136].flatMap((x) => [line([[x, 2], [x, 18]]), line([[x, 86], [x, 102]])]),
        ...[34, 52, 70].flatMap((y) => [line([[2, y], [18, y]]), line([[150, y], [166, y]])]),
        main("rectangle", 16, 16, 136, 72, t.body),
      ];
  }
}

export function freshId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

export const mainId = (id: string) => `el_${id}`;

function sdmFor(type: ComponentType, id: string) {
  return { id, type, profile: DEFAULT_PROFILE[type], params: {} };
}

// The whole component as a group of skeletons, top-left at (x, y). The outline is last in its
// layer order so its bound label draws over the marks behind it.
export function createComponentGroup(type: ComponentType, x: number, y: number, id: string = freshId(type), label: string | null = TYPE_LABEL[type]): Skeleton[] {
  const group = `grp_${id}`;
  return draft(type).map((d, i) => {
    const { main: isMain, vertical, ...rest } = d as Draft & { vertical?: string };
    const el: Skeleton = {
      ...rest,
      id: isMain ? mainId(id) : `part_${id}_${i}`,
      x: (d.x as number) + x,
      y: (d.y as number) + y,
      groupIds: [group],
      customData: isMain ? { sdm: sdmFor(type, id) } : { sdmPart: { of: id } },
    };
    if (isMain && label !== null) el.label = { text: label, fontSize: 16, fontFamily: 1, verticalAlign: vertical ?? "middle", textAlign: "center" };
    return el;
  });
}

// Just the outline, for callers that place one shape (reference graphs lay out their own groups).
export function createComponent(type: ComponentType, x: number, y: number, id: string = freshId(type)): Skeleton {
  return createComponentGroup(type, x, y, id).find((s) => s.id === mainId(id))!;
}
