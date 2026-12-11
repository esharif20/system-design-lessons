// A sketch as line icons joined by lines. The icons are ours, on a 24 by 24 grid, stroke only.
import type { Icon, Sketch } from "./sketch";

const box = "M4 5h16v14H4z";
const cylinder = "M5 6c0-4 14-4 14 0s-14 4-14 0v12c0 4 14 4 14 0V6";
export const ICON_PATHS: Record<Icon, string> = {
  client: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-8 16-8 16 0",
  load_balancer: "M3 12h6M9 12l10-7M9 12h10M9 12l10 7",
  app_server: "M4 4h16v7H4zM4 13h16v7H4zM8 7.5h.01M8 16.5h.01",
  cache: "M13 2 5 14h6l-1 8 9-13h-6z",
  database: `${cylinder}M5 12c0 4 14 4 14 0`,
  queue: "M3 7h4v10H3zM10 7h4v10h-4zM17 7h4v10h-4z",
  llm_call: "M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z",
  cdn: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18",
  object_store: "M4 6h16l-2 14H6zM3 6h18",
  search_index: "M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l6 6",
  api_gateway: "M5 21V8l7-5 7 5v13M3 21h18M10 21v-6h4v6",
  worker: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2",
  rate_limiter: "M4 5h16l-6 7v7l-4-2v-5z",
  table: `${box}M4 10h16M10 10v9`,
  document: "M6 3h8l4 4v14H6zM9 12h6M9 16h6",
  graph_store: "M7 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM17 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM10 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM9 7.5l6 2M7.5 9l2 7M16 12l-3.5 4.5",
  index: "M4 5h11M4 10h7M4 15h9M4 20h5M18 4v16M15 17l3 3 3-3",
  memtable: "M6 6h12v12H6zM9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3",
  disk: "M4 5h16v4H4zM4 11h16v4H4zM4 17h16v3H4z",
  tree: "M9 3h6v4H9zM3 16h6v4H3zM15 16h6v4h-6zM12 7v4M6 16v-5h12v5",
};

const W = 180;
const H = 100;
const SIZE = 22; // an icon's side
const GAP = 14; // how far a line stops short of an icon's centre

export function Diagram({ sketch }: { sketch: Sketch }) {
  const cols = Math.max(1, ...sketch.nodes.map((n) => n.col + 1));
  const inCol = (c: number) => sketch.nodes.filter((n) => n.col === c).length;
  const step = Math.min(52, W / cols);
  const spots = sketch.nodes.map((n) => {
    const rise = Math.min(34, (H - SIZE) / Math.max(1, inCol(n.col) - 1));
    return { x: W / 2 + (n.col - (cols - 1) / 2) * step, y: H / 2 + (n.row - (inCol(n.col) - 1) / 2) * rise };
  });
  const lines = sketch.edges.flatMap(([a, b]) => {
    const p = spots[a];
    const q = spots[b];
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d <= GAP * 2) return [];
    const ux = (q.x - p.x) / d;
    const uy = (q.y - p.y) / d;
    return [`M${p.x + ux * GAP} ${p.y + uy * GAP}L${q.x - ux * GAP} ${q.y - uy * GAP}`];
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round" className="block h-auto w-full">
      <path d={lines.join("")} strokeWidth="1" className="stroke-faint" />
      {sketch.nodes.map((n, i) => (
        <path key={i} d={ICON_PATHS[n.icon]} transform={`translate(${spots[i].x - SIZE / 2} ${spots[i].y - SIZE / 2}) scale(${SIZE / 24})`} strokeWidth="1.6" className="stroke-ink" />
      ))}
    </svg>
  );
}
