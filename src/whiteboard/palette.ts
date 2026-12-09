import type { DesignGraph } from "@/src/contracts/graph";

import { createComponent, createComponentGroup, mainId, TYPE_LABEL, type Skeleton } from "./kit";

export { createComponent, createComponentGroup, type Skeleton };

// Cell size for laying out reference solutions; the kit shapes are all smaller than this.
const W = 184;
const H = 112;
const GAP_X = 96;
const GAP_Y = 40;

// Left-to-right layout by depth from the nodes nothing points at; for reference solutions.
// Labels are bound text, which needs a browser to build; they are on for drawing and off for pure logic and tests.
export function graphToElements(graph: DesignGraph, opts: { labels?: boolean } = {}): Skeleton[] {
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
    const group = createComponentGroup(n.type, d * (W + GAP_X), row * (H + GAP_Y), n.id, opts.labels ? (n.label ?? TYPE_LABEL[n.type]) : null);
    // The reference's own profile, params and label replace the defaults on the outline.
    const m = group.find((g) => g.id === mainId(n.id))!;
    m.customData = { sdm: { id: n.id, type: n.type, profile: n.profile, params: n.params, ...(n.label ? { label: n.label } : {}) } };
    out.push(...group);
  }
  const pos = new Map(out.filter((s) => s.id.startsWith("el_")).map((s) => [s.id, s as unknown as { x: number; y: number }]));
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
