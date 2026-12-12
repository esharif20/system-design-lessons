// Each box's busy % as the work slots it stands for: they fill as the box gets busier, and past 100%
// the requests with no slot to go to line up after them.
import type { DesignGraph, NodeMetrics } from "@/src/contracts";
import { machineFor } from "./facts";

export function Machines({ graph, nodes, labelOf }: { graph: DesignGraph; nodes: NodeMetrics[]; labelOf: (id: string) => string }) {
  const rows = nodes
    .flatMap((r) => {
      const node = graph.nodes.find((n) => n.id === r.id);
      const m = node && machineFor(node, r);
      return m ? [{ id: r.id, u: r.utilisation, m }] : [];
    })
    .sort((a, b) => b.u - a.u);
  if (!rows.length) return null;
  return (
    <section aria-label="How busy each box is" className="@container">
      <h3 className="t-label">How busy each box is</h3>
      <p className="t-caption mt-0.5 max-w-[68ch]">A square is a work slot: one request being served. When every slot is full, new requests wait in line.</p>
      <ul className="mt-2">
        {rows.map(({ id, u, m }) => {
          const over = u > 1;
          const unit = `${m.slots.toLocaleString("en-GB")} ${m.kind}${m.slots === 1 ? "" : "s"}`;
          return (
            <li key={id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-t border-grid-fine py-2 @xl:grid-cols-[minmax(0,12rem)_4rem_minmax(0,1fr)]">
              <span className="t-ui truncate">{labelOf(id)}</span>
              <span className={`num text-end text-sm ${over ? "font-semibold text-bad" : u >= 0.8 ? "text-gold" : "text-ink"}`}>{Math.round(u * 100)}%</span>
              <span className="col-span-full flex flex-wrap items-center gap-x-3 gap-y-1 @xl:col-span-1">
                <span aria-hidden className="flex gap-[3px]">
                  {Array.from({ length: m.shown }, (_, i) => {
                    const fill = Math.min(1, Math.max(0, m.busy - i));
                    return (
                      <span key={i} data-slot className={`relative size-3 overflow-hidden rounded-[2px] border ${over ? "border-bad" : "border-muted"}`}>
                        <span className={`absolute inset-0 origin-bottom transition-transform duration-300 ease-out starting:scale-y-0 motion-reduce:transition-none ${over ? "bg-bad" : u >= 0.8 ? "bg-gold" : "bg-accent"}`} style={{ transform: `scaleY(${fill})` }} />
                      </span>
                    );
                  })}
                  {m.waiting > 0 && <span className="ms-1.5 flex gap-[3px]">{Array.from({ length: m.waiting }, (_, i) => <span key={i} data-waiting className="size-3 rounded-full border border-dashed border-bad bg-[#fcefe8]" />)}</span>}
                </span>
                <span className="t-caption">{unit}{m.each > 1 && `, ${m.each.toLocaleString("en-GB")} to a square`}{over && <span className="text-bad">. Full, and the line keeps growing</span>}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
