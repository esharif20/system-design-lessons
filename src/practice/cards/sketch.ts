// The small diagram on a problem card, worked out from the problem's reference design so that none is
// drawn by hand. The weakest approach (rank 1) is drawn: it shows the system without giving away
// the answers that score better. Pure.
import type { ComponentType, DesignGraph, Problem } from "@/src/contracts";

export type Icon = ComponentType | "table" | "document" | "graph_store" | "index" | "memtable" | "disk" | "tree";
export type Sketch = { nodes: { icon: Icon; col: number; row: number }[]; edges: [number, number][] };

type Draft = { ids: string[]; icons: Icon[]; edges: [string, string][] };

const chain = (...icons: Icon[]): Draft => ({ ids: icons.map(String), icons, edges: icons.slice(1).map((to, i) => [icons[i], to]) });

function draft(p: Problem): Draft {
  const first = [...p.approaches].sort((a, b) => a.rank - b.rank)[0];
  if (first?.model) {
    const kind = new Map(first.model.stores.map((s) => [s.id, s.kind === "relational" ? "table" : s.kind === "document" ? "document" : "graph_store"] as const));
    return { ids: first.model.entities.map((e) => e.id), icons: first.model.entities.map((e) => kind.get(e.store)!), edges: first.model.relationships.map((r) => [r.from, r.to]) };
  }
  if (p.lab?.pg) return first?.lab?.indexes.length ? chain("client", "index", "table") : chain("client", "table");
  if (p.lab?.lsm) {
    const engine = first?.lab?.lsm?.engine ?? p.lab.lsm.start.engine;
    return engine === "btree" ? chain("client", "tree", "disk") : chain("client", "memtable", "disk");
  }
  return fromGraph(first?.graph ?? p.start);
}

function fromGraph(g: DesignGraph | undefined): Draft {
  return { ids: g?.nodes.map((n) => n.id) ?? [], icons: g?.nodes.map((n) => n.type) ?? [], edges: g?.edges.map((e) => [e.from, e.to]) ?? [] };
}

// A node's column is its fewest steps from a source, which stays finite when a design loops back.
export const sketchOf = (p: Problem): Sketch => place(draft(p));
export const sketchGraph = (g: DesignGraph): Sketch => place(fromGraph(g));

function place({ ids, icons, edges }: Draft): Sketch {
  const at = new Map(ids.map((id, i) => [id, i]));
  const pairs = [...new Set(edges.filter(([a, b]) => a !== b).map(([a, b]) => `${at.get(a)} ${at.get(b)}`))].map((s) => s.split(" ").map(Number) as [number, number]);
  const col = ids.map(() => -1);
  let queue = ids.map((_, i) => i).filter((i) => !pairs.some(([, to]) => to === i));
  if (!queue.length && ids.length) queue = [0];
  queue.forEach((i) => (col[i] = 0));
  for (let k = 0; k < queue.length; k++) {
    for (const [from, to] of pairs) {
      if (from !== queue[k] || col[to] >= 0) continue;
      col[to] = col[from] + 1;
      queue.push(to);
    }
  }
  const used: number[] = [];
  const nodes = icons.map((icon, i) => {
    const c = Math.max(0, col[i]);
    const row = used[c] ?? 0;
    used[c] = row + 1;
    return { icon, col: c, row };
  });
  return { nodes, edges: pairs };
}
