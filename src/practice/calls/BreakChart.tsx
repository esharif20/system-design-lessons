// GH-104: p99 against load, with the learner's call and the real breaking point marked. The lines are
// SVG stretched to fit; every word is HTML on top, so text keeps its size on a phone.
import { ms } from "@/src/scenario/runs";
import { opLabel } from "@/src/slices/doc";
import { BREAK, type Break } from "@/src/slices/sweep";

const times = (x: number) => `×${x}`;

export function BreakChart({ found, predicted }: { found: Break; predicted: number }) {
  const { at, limit, points } = found;
  const right = Math.min(BREAK.to, Math.max(at ?? BREAK.to, predicted) * 1.25);
  const shown = points.filter((p) => p.x <= right + 1e-9);
  const top = Math.max(...shown.map((p) => p.p99Ms), limit?.ms ?? 0) * 1.1 || 1;
  // Load is drawn on a log scale, since a call is scored by its ratio to the truth.
  const px = (x: number) => (Math.log(x / BREAK.from) / Math.log(right / BREAK.from)) * 100;
  const py = (v: number) => 100 - (v / top) * 100;
  // A label keeps inside the plot: it hangs to the left of its line past the middle.
  const tag = (x: number) => (px(x) > 50 ? { right: `${100 - px(x)}%` } : { left: `${px(x)}%` });
  const end = at ?? BREAK.to;
  // Called on a box that cannot keep up, the break sits away from the p99 line, so the chart says why.
  const busy = at !== null && found.point.failed?.busy;
  const backlog = at !== null && found.point.failed?.backlog;
  return (
    <figure>
      <figcaption className="t-caption">{limit?.op ? `${opLabel(limit.op)} p99` : "p99"} as load grows</figcaption>
      <div className="relative mt-1 h-40 border-b border-l border-grid-major" aria-hidden>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
          {limit && <line x1="0" x2="100" y1={py(limit.ms)} y2={py(limit.ms)} className="stroke-bad" strokeWidth="1" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />}
          <line x1={px(predicted)} x2={px(predicted)} y1="0" y2="100" className="stroke-accent" strokeWidth="1.5" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
          <line x1={px(end)} x2={px(end)} y1="0" y2="100" className="stroke-ink" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          <polyline points={shown.map((p) => `${px(p.x)},${py(p.p99Ms)}`).join(" ")} fill="none" className="stroke-ink" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="t-label absolute top-0 bg-paper px-1 font-medium text-accent" style={tag(predicted)}>Your call <span className="num">{times(predicted)}</span></span>
        <span className="t-label absolute top-6 bg-paper px-1 font-medium text-ink" style={tag(end)}>{at === null ? "Still held" : busy ? "Over 100% busy" : backlog ? "Backlog too long" : "Broke"} <span className="num">{times(end)}</span></span>
        {limit && <span className="t-label absolute left-1 -translate-y-full text-bad" style={{ top: `${py(limit.ms)}%` }}>Limit <span className="num">{ms(limit.ms)}</span></span>}
      </div>
      <div className="t-caption num flex justify-between" aria-hidden><span>×1</span><span>{times(Number(right.toFixed(1)))}</span></div>
      {busy && <p className="t-caption">The p99 comes from a short run, which ends before the backlog shows. The break is where a part goes over 100% busy.</p>}
      {backlog && <p className="t-caption">The p99 comes from a short run, which ends before the backlog shows. The break is where the queue falls too far behind over the full load.</p>}
      <table className="sr-only">
        <caption>p99 at each load tried</caption>
        <thead><tr><th>Load</th><th>p99</th><th>Checks</th></tr></thead>
        <tbody>{shown.map((p) => <tr key={p.x}><td>{times(p.x)}</td><td>{ms(p.p99Ms)}</td><td>{p.failed?.busy ? "Over 100% busy" : p.failed?.backlog ? "Backlog too long" : p.failed ? "Failed" : "Held"}</td></tr>)}</tbody>
      </table>
    </figure>
  );
}
