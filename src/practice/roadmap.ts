// Where each pattern sits on the roadmap: its column is the longest chain of prerequisites before it,
// so every arrow points forwards. Pure.
type Node = { id: string; needs: string[] };

export type Placed<T> = T & { col: number; row: number };

export function layout<T extends Node>(patterns: T[]): { nodes: Placed<T>[]; cols: number; rows: number } {
  const byId = new Map(patterns.map((p) => [p.id, p]));
  const depth = new Map<string, number>();
  const col = (id: string): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    const d = Math.max(0, ...byId.get(id)!.needs.map((n) => col(n) + 1));
    depth.set(id, d);
    return d;
  };
  // Column by column, each pattern sits as near as it can to the rows it builds on, which keeps the
  // arrows short and mostly uncrossed.
  const row = new Map<string, number>();
  const level = (id: string) => {
    const needs = byId.get(id)!.needs;
    return needs.length ? needs.reduce((sum, n) => sum + row.get(n)!, 0) / needs.length : 0;
  };
  patterns.forEach((p) => col(p.id));
  const cols = Math.max(0, ...depth.values()) + (patterns.length ? 1 : 0);
  for (let c = 0; c < cols; c++) {
    let free = 0;
    for (const p of patterns.filter((x) => depth.get(x.id) === c).map((x) => ({ id: x.id, at: level(x.id) })).sort((a, b) => a.at - b.at)) {
      row.set(p.id, Math.max(free, Math.floor(p.at)));
      free = row.get(p.id)! + 1;
    }
  }
  const nodes = patterns.map((p) => ({ ...p, col: depth.get(p.id)!, row: row.get(p.id)! }));
  return { nodes, cols, rows: Math.max(0, ...row.values()) + (patterns.length ? 1 : 0) };
}
