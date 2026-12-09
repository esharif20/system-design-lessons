import { histogram } from "./runs";

// Spread of one metric across Monte Carlo runs. Your design is a solid blue line; each reference is
// an unlabelled grey tick, so no one can tell which is which before the reveal.
export function Histogram({ title, values, mine, ticks, format }: { title: string; values: number[]; mine: number; ticks: number[]; format: (v: number) => string }) {
  const h = histogram(values, 14, [mine, ...ticks]);
  const lo = h.edges[0];
  const hi = h.edges[h.edges.length - 1];
  const x = (v: number) => ((v - lo) / (hi - lo || 1)) * 100;
  const top = Math.max(1, ...h.counts);
  return (
    <figure className="min-w-0">
      <figcaption className="flex items-baseline justify-between text-xs">
        <span className="text-neutral-600">{title}</span>
        <span className="font-mono tabular-nums text-[#004add]">{format(mine)}</span>
      </figcaption>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="mt-1 h-20 w-full border border-neutral-300 bg-white" role="img" aria-label={`${title}: your design ${format(mine)}`}>
        {h.counts.map((c, i) => (
          <rect key={i} x={x(h.edges[i]) + 0.3} width={x(h.edges[i + 1]) - x(h.edges[i]) - 0.6} y={40 - (c / top) * 36} height={(c / top) * 36} fill="#c9d6ee" />
        ))}
        {ticks.map((t, i) => <line key={i} data-testid="reference-tick" x1={x(t)} x2={x(t)} y1="0" y2="40" stroke="#5e6e82" strokeWidth="0.6" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />)}
        <line x1={x(mine)} x2={x(mine)} y1="0" y2="40" stroke="#004add" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-0.5 flex justify-between font-mono text-[10px] text-neutral-500"><span>{format(lo)}</span><span>{format(hi)}</span></div>
    </figure>
  );
}
