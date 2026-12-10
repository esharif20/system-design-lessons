// The component kit: one hand-drawn Excalidraw shape per component type, built as a group of
// skeletons (outline, marks, label). The outline carries customData.sdm, so arrows bind to it and
// canvasToGraph reads it; every other piece carries customData.sdmPart and is skipped quietly.
// Marks are `line` elements because Excalidraw lets arrows bind to rectangles, diamonds and
// ellipses but not to lines. Under them all lies an invisible rectangle over the whole box, which is
// what arrows bind to (outline.ts).
import { PROFILES, type ComponentType } from "@/src/contracts/components";
import { boxOf, outlineShape, type El } from "./outline";

export type Skeleton = Record<string, unknown> & { id: string; type: string };

export const TYPE_LABEL: Record<ComponentType, string> = {
  client: "Client",
  load_balancer: "Load balancer",
  app_server: "App server",
  cache: "Cache",
  database: "Database",
  queue: "Queue",
  llm_call: "LLM call",
  cdn: "CDN",
  object_store: "Object store",
  search_index: "Search index",
  api_gateway: "API gateway",
  worker: "Worker",
  rate_limiter: "Rate limiter",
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
  cdn: "cloudfront",
  object_store: "s3",
  search_index: "elasticsearch",
  api_gateway: "aws_api_gateway",
  worker: "node",
  rate_limiter: "redis_token_bucket",
};

// Tones follow the scene kit's categories (spec section 5). The three stores that would share the
// storage purple (database, object store, search index) take a tone each, so they read apart.
const TONE = {
  neutral: { body: "#e8ecf3", light: "#f4f6fa", dark: "#c3ccdb" },
  compute: { body: "#cfe2fb", light: "#e6f0fd", dark: "#9fc3f3" },
  memory: { body: "#c4ebe4", light: "#e1f6f2", dark: "#8fd4c8" },
  storage: { body: "#ddd0f3", light: "#efe8fa", dark: "#bba6e3" },
  async: { body: "#f6e9b0", light: "#fbf4d4", dark: "#e5cf74" },
  model: { body: "#f6cfe3", light: "#fbe6f1", dark: "#e8a2c6" },
  blob: { body: "#cdebd6", light: "#e5f5ea", dark: "#9dd3af" },
  index: { body: "#fbdac0", light: "#fdede0", dark: "#f2b183" },
} as const;
export const TYPE_TONE: Record<ComponentType, keyof typeof TONE> = {
  client: "neutral",
  load_balancer: "compute",
  app_server: "compute",
  cache: "memory",
  database: "storage",
  queue: "async",
  llm_call: "model",
  // A tone says what a part does: the CDN is an edge cache (memory); the gateway, worker pool and
  // limiter handle requests (compute).
  cdn: "memory",
  object_store: "blob",
  search_index: "index",
  api_gateway: "compute",
  worker: "compute",
  rate_limiter: "compute",
};

const INK = "#14181f";
const BOLT = "#ffd43b";
// The drawn box of each glyph: a dropped component is centred on the pointer by it.
export const SIZE: Record<ComponentType, { w: number; h: number }> = {
  client: { w: 168, h: 94 },
  load_balancer: { w: 184, h: 112 },
  app_server: { w: 176, h: 96 },
  cache: { w: 174, h: 104 },
  database: { w: 150, h: 104 },
  queue: { w: 176, h: 84 },
  llm_call: { w: 168, h: 104 },
  cdn: { w: 184, h: 80 },
  object_store: { w: 150, h: 104 },
  search_index: { w: 172, h: 96 },
  api_gateway: { w: 176, h: 104 },
  worker: { w: 184, h: 76 },
  rate_limiter: { w: 176, h: 104 },
};

// A mark drawn after the main shape sits over its label, so it keeps clear of the text (kit.test.ts).
type Pt = [number, number];
type Draft = Skeleton & { main?: true };

const base = { roughness: 1, strokeColor: INK, strokeWidth: 1.5, opacity: 100, fillStyle: "solid", strokeStyle: "solid" } as const;

// A closed or open line from absolute points (relative to the group origin).
function line(pts: Pt[], o: { fill?: string; stroke?: string; width?: number } = {}): Draft {
  const [x0, y0] = pts[0];
  const closed = o.fill !== undefined;
  const pp = closed ? [...pts, pts[0]] : pts;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  // The box must match the points. Excalidraw's converter otherwise sets a line to 100 by 0
  // (`width || 100`), and a group resize then scales the points by that wrong box, which flattened
  // the rate limiter's funnel into a bar (GH-55). A box is never 0 wide or high, because the
  // converter would read 0 as "use the default".
  const span = (v: number[]) => Math.max(Math.max(...v) - Math.min(...v), 0.01);
  return {
    ...base,
    id: "",
    type: "line",
    x: x0,
    y: y0,
    width: span(xs),
    height: span(ys),
    points: pp.map(([x, y]) => [x - x0, y - y0]),
    backgroundColor: o.fill ?? "transparent",
    strokeColor: o.stroke ?? INK,
    strokeWidth: o.width ?? 1.5,
    roundness: null,
  };
}
const rectPts = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
// A gear: `teeth` square teeth around a hub, as one closed outline.
const gearPts = (cx: number, cy: number, r: number, teeth = 8): Pt[] =>
  Array.from({ length: teeth * 4 }, (_, i) => {
    const a = ((Math.floor(i / 2) + (i % 2 ? 0.5 : 0)) / (teeth * 2)) * 2 * Math.PI;
    const rr = Math.floor(i / 2) % 2 === 0 ? r : r * 0.72;
    return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)] as Pt;
  });
const ellipsePts = (cx: number, cy: number, rx: number, ry: number, n = 22): Pt[] =>
  Array.from({ length: n }, (_, i) => [cx + rx * Math.cos((i / n) * 2 * Math.PI), cy + ry * Math.sin((i / n) * 2 * Math.PI)] as Pt);

// Points along an elliptical arc, angles in degrees (0 is right, 270 is the top).
const arcPts = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n = 12): Pt[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as Pt;
  });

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
        line([[132, 28], [132.1, 28]], { width: 6 }),
        line([[146, 28], [146.1, 28]], { width: 6 }),
      ];
    case "load_balancer": // a diamond with a fan-out beside it: one road in, several out
      return [
        main("diamond", 0, 0, 184, 112, t.body),
        line([[132, 16], [150, 16], [172, 4]], { width: 2.5 }),
        line([[150, 16], [180, 16]], { width: 2.5 }),
        line([[150, 16], [172, 28]], { width: 2.5 }),
        ...([[172, 4], [180, 16], [172, 28]] as Pt[]).map(([x, y]) => line(ellipsePts(x, y, 4, 4, 8), { fill: INK })),
      ];
    case "cache": // a lightning bolt as tall as the part, with the label block behind it
      return [main("rectangle", 46, 12, 128, 80, t.body), line([[26, 0], [0, 60], [18, 60], [9, 104], [45, 40], [26, 40], [39, 0]], { fill: BOLT })];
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
    case "llm_call": // a chat bubble with a sparkle
      return [
        line([[14, 0], [154, 0], [168, 14], [168, 66], [154, 80], [66, 80], [30, 104], [38, 80], [14, 80], [0, 66], [0, 14]], { fill: t.body }),
        line([[146, 6], [150, 15], [159, 19], [150, 23], [146, 32], [142, 23], [133, 19], [142, 15]], { fill: "#ffffff" }),
        main("rectangle", 0, 0, 168, 80, t.body, { transparent: true }),
      ];
    case "cdn": // a globe at the edge of the box
      return [
        main("rectangle", 60, 14, 124, 76, t.body),
        line(ellipsePts(30, 52, 30, 40), { fill: t.light }),
        line(ellipsePts(30, 52, 13, 40, 18), { fill: t.light }),
        line([[0, 52], [60, 52]]),
        line([[4, 32], [56, 32]]),
        line([[4, 72], [56, 72]]),
      ];
    case "object_store": // a bucket with its handle, then the invisible outline for the label
      return [
        line(arcPts(75, 32, 68, 31, 180, 360), { width: 3 }),
        line([[0, 32], [20, 104], [130, 104], [150, 32]], { fill: t.body }),
        line(ellipsePts(75, 32, 75, 10), { fill: t.light }),
        main("rectangle", 0, 22, 150, 82, t.body, { transparent: true }),
      ];
    case "search_index": // an inverted list (term, then its entries) under a large magnifier
      return [
        main("rectangle", 0, 0, 144, 96, t.body, { vertical: "bottom" }),
        ...[16, 32, 48].flatMap((y) => [line([[14, y], [32, y]], { width: 4 }), line([[42, y], [94, y]])]),
        line([[148, 40], [172, 66]], { width: 7 }),
        line(ellipsePts(134, 26, 20, 20), { fill: "#ffffff", width: 3 }),
      ];
    case "api_gateway": // an arch everything passes through
      return [
        line([...arcPts(88, 54, 88, 54, 180, 360, 18), [176, 104], [148, 104], ...arcPts(88, 56, 60, 34, 360, 180, 14), [28, 104], [0, 104]], { fill: t.body }),
        main("rectangle", 0, 0, 176, 104, t.body, { transparent: true }),
      ];
    case "worker": // a large gear driving the box
      return [
        main("rectangle", 56, 14, 128, 76, t.body),
        line(gearPts(28, 52, 28, 9), { fill: t.dark }),
        line(ellipsePts(28, 52, 9, 9, 14), { fill: "#ffffff" }),
      ];
    case "rate_limiter": // a funnel: wide in, narrow out
      return [
        line([[0, 0], [176, 0], [108, 68], [108, 104], [68, 104], [68, 68]], { fill: t.body }),
        main("rectangle", 0, 0, 176, 52, t.body, { transparent: true }),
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
  const drafts = draft(type);
  const ring = outlineShape(id, boxOf((drafts as unknown as El[]).map((d) => ({ ...d, x: d.x! + x, y: d.y! + y }))), [group]);
  const parts = drafts.map((d, i) => {
    const { main: isMain, vertical, ...rest } = d as Draft & { vertical?: string };
    const el: Skeleton = {
      ...rest,
      id: isMain ? mainId(id) : `part_${id}_${i}`,
      x: (d.x as number) + x,
      y: (d.y as number) + y,
      groupIds: [group],
      customData: isMain ? { sdm: sdmFor(type, id) } : { sdmPart: { of: id } },
    };
    // Ink set here, not inherited: bound text takes its container's stroke, and the cylinder's and the
    // bucket's outlines are transparent, which hid their labels.
    if (isMain && label !== null) el.label = { text: label, fontSize: 16, fontFamily: 1, verticalAlign: vertical ?? "middle", textAlign: "center", strokeColor: INK };
    return el;
  });
  return [ring, ...parts];
}

// Just the outline, for callers that place one shape (reference graphs lay out their own groups).
export function createComponent(type: ComponentType, x: number, y: number, id: string = freshId(type)): Skeleton {
  return createComponentGroup(type, x, y, id).find((s) => s.id === mainId(id))!;
}
