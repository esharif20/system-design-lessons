// GH-120: where each box of a reference design goes: left to right by its longest path from the client,
// and up or down so that no two arrows cross and none runs through a box. Queues, workers and what only
// they reach lean to the bottom. The search is seeded, so a design is always drawn the same way.
type G = { nodes: { id: string; type: string }[]; edges: { id: string; from: string; to: string; async?: boolean }[] };
export type Spot = { col: number; row: number };
export const CELL = { w: 184, h: 112, gapX: 112, gapY: 40 }; // every kit shape fits in w by h
const H = CELL.h / (CELL.h + CELL.gapY); // a box's height, in rows
const W = CELL.w / (CELL.w + CELL.gapX); // its width, in columns
type P = [number, number];
const side = (a: P, b: P, c: P) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const cross = (a: P, b: P, c: P, d: P) => side(a, b, c) * side(a, b, d) < -1e-9 && side(c, d, a) * side(c, d, b) < -1e-9;


export function columns(g: G): Map<string, number> {
  const col = new Map<string, number>();
  const visit = (id: string, path: string[]): number => {
    if (col.has(id)) return col.get(id)!;
    const from = g.edges.filter((e) => e.to === id && e.from !== id && !path.includes(e.from)).map((e) => visit(e.from, [...path, id]) + 1);
    const c = Math.max(0, ...from);
    col.set(id, c);
    return c;
  };
  for (const n of g.nodes) visit(n.id, []);
  return col;
}
// Arrows that cross, and arrows that run through a box they do not belong to.
export function faults(g: G, at: Map<string, Spot>) {
  const seen = new Set<string>();
  const es = g.edges.filter((e) => { const k = e.from + ">" + e.to; return !seen.has(k) && !!seen.add(k); });
  const line = es.map((e) => { const a = at.get(e.from)!, b = at.get(e.to)!; return [[a.col + W, a.row], [b.col, b.row]] as [P, P]; });
  let crossings = 0, through = 0;
  es.forEach((e, i) => {
    for (let j = i + 1; j < es.length; j++) {
      const f = es[j];
      if (e.from === f.from || e.to === f.to || e.from === f.to || e.to === f.from) continue;
      if (cross(line[i][0], line[i][1], line[j][0], line[j][1])) crossings++;
    }
    const [a, b] = line[i];
    for (const [id, s] of at) {
      if (id === e.from || id === e.to || s.col <= a[0] - W || s.col >= b[0]) continue;
      const y = (x: number) => a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
      const pad = H / 2 + 0.12;
      const y0 = y(s.col), y1 = y(s.col + W);
      if (Math.min(y0, y1) < s.row + pad && Math.max(y0, y1) > s.row - pad) through++;
    }
  });
  return { crossings, through };
}

export function layout(g: G): Map<string, Spot> {
  if (!g.nodes.length) return new Map();
  const col = columns(g);
  const last = Math.max(...col.values());
  const down = new Set(g.nodes.filter((n) => n.type === "queue" || n.type === "worker").map((n) => n.id));
  for (let i = 0; i < g.nodes.length; i++) for (const e of g.edges) if (down.has(e.from) && g.edges.every((f) => f.to !== e.to || down.has(f.from))) down.add(e.to);
  const only = new Set(g.edges.filter((e) => g.edges.every((f) => (f.from === e.from) === (f.to === e.to))).map((e) => e.id));
  const score = (at: Map<string, Spot>) => {
    const f = faults(g, at);
    let s = 1000 * (f.crossings + f.through);
    const start = at.get(g.nodes[0].id)!; // where the design begins; only distances from it count
    const rows = [...at.values()].map((v) => v.row);
    s += 3 * (Math.max(...rows) - Math.min(...rows));
    // Level arrows read best, most of all where an arrow is the only way on from one box to the next.
    for (const e of g.edges) { const dy = at.get(e.from)!.row - at.get(e.to)!.row; if (dy) s += dy ** 2 + (only.has(e.id) ? 3 : 0.3); }
    for (const n of g.nodes) { const v = at.get(n.id)!; if (down.has(n.id)) s -= 0.5 * (v.row - start.row);
      for (const m of g.nodes) if (m.id < n.id) { const w = at.get(m.id)!; if (w.col === v.col && Math.abs(w.row - v.row) < 1) s += 5000; } }
    return s;
  };
  let seed = 1; const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  let best: Map<string, Spot> | null = null, bestS = Infinity;
  for (let t = 0; t < 12; t++) {
    const used = new Map<number, number>();
    const order = t === 0 ? g.nodes : [...g.nodes].map((n) => [rnd(), n] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const at = new Map<string, Spot>();
    for (const n of order) { const c = col.get(n.id)!; const k = used.get(c) ?? 0; used.set(c, k + 1); at.set(n.id, { col: c, row: k % 2 ? -(k + 1) / 2 : k / 2 }); }
    let s = score(at);
    for (let better = true; better; ) {
      better = false;
      // One box at a time cannot straighten a chain, so everything up to a column moves together too.
      for (let c = 0; c < last; c++) for (const by of [-1, -0.5, 0.5, 1]) {
        const left = g.nodes.map((n) => at.get(n.id)!).filter((v) => v.col <= c);
        for (const v of left) v.row += by;
        const q = score(at);
        if (q < s - 1e-9) { s = q; better = true; } else for (const v of left) v.row -= by;
      }
      for (const n of g.nodes) {
        const v = at.get(n.id)!;
        for (let r = -3; r <= 3; r += 0.5) { const old = v.row; if (r === old) continue; v.row = r; const q = score(at); if (q < s - 1e-9) { s = q; better = true; } else v.row = old; }
        for (const m of g.nodes) { const w = at.get(m.id)!; if (m.id <= n.id || w.col !== v.col) continue; [v.row, w.row] = [w.row, v.row]; const q = score(at); if (q < s - 1e-9) { s = q; better = true; } else [v.row, w.row] = [w.row, v.row]; }
      }
    }
    if (s < bestS) { bestS = s; best = new Map([...at].map(([k, v]) => [k, { ...v }])); }
  }
  const top = Math.min(...[...best!.values()].map((v) => v.row));
  for (const v of best!.values()) v.row -= top;
  return best!;
}
