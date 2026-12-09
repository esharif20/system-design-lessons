import { PROFILES, type ComponentType } from "@/src/contracts/components";
import type { DesignGraph } from "@/src/contracts/graph";

// Plain Excalidraw element skeletons (input to convertToExcalidrawElements). The look is a
// placeholder until the UI round; the data lives in customData.sdm.
export type Skeleton = Record<string, unknown> & { id: string; type: string };

const W = 140;
const H = 64;
const GAP_X = 120;
const GAP_Y = 40;

function freshId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createComponent(type: ComponentType, x: number, y: number, id: string = freshId(type)): Skeleton {
  return {
    id: `el_${id}`,
    type: "rectangle",
    x,
    y,
    width: W,
    height: H,
    customData: { sdm: { id, type, profile: PROFILES[type][0], params: {} } },
  };
}

// Left-to-right layout by depth from the nodes nothing points at; for reference solutions.
export function graphToElements(graph: DesignGraph): Skeleton[] {
  const depth = new Map<string, number>();
  const incoming = new Set(graph.edges.map((e) => e.to));
  const roots = graph.nodes.filter((n) => !incoming.has(n.id)).map((n) => n.id);
  const queue = roots.length ? roots : graph.nodes.slice(0, 1).map((n) => n.id);
  queue.forEach((id) => depth.set(id, 0));
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    for (const e of graph.edges) {
      if (e.from === id && !depth.has(e.to)) {
        depth.set(e.to, depth.get(id)! + 1);
        queue.push(e.to);
      }
    }
  }
  const rowsUsed = new Map<number, number>();
  const out: Skeleton[] = [];
  for (const n of graph.nodes) {
    const d = depth.get(n.id) ?? 0;
    const row = rowsUsed.get(d) ?? 0;
    rowsUsed.set(d, row + 1);
    out.push({
      id: `el_${n.id}`,
      type: "rectangle",
      x: d * (W + GAP_X),
      y: row * (H + GAP_Y),
      width: W,
      height: H,
      customData: { sdm: { id: n.id, type: n.type, profile: n.profile, params: n.params, ...(n.label ? { label: n.label } : {}) } },
    });
  }
  const pos = new Map(out.map((s) => [s.id, s as unknown as { x: number; y: number }]));
  for (const e of graph.edges) {
    const a = pos.get(`el_${e.from}`)!;
    const b = pos.get(`el_${e.to}`)!;
    const { from: _f, to: _t, id, ...rest } = e;
    out.push({
      id: `ar_${id}`,
      type: "arrow",
      x: a.x + W,
      y: a.y + H / 2,
      width: Math.max(b.x - a.x - W, 1),
      height: b.y - a.y,
      start: { id: `el_${e.from}` },
      end: { id: `el_${e.to}` },
      customData: { sdm: { id, ...rest } },
    });
  }
  return out;
}
