// Each box's busy % as the work slots it stands for: they fill as the box gets busier, and past 100%
// the requests with no slot to go to line up after them. A replicated database gets a row for its
// leaders and one for its followers, which are rarely as busy as each other.
import type { DesignGraph, NodeMetrics, TestCase } from "@/src/contracts";
import { groupsOf, type Group } from "./facts";

const pct = (u: number) => `${Math.round(u * 100)}%`;

function Slots({ g }: { g: Group }) {
  const over = g.u > 1;
  return (
    <span data-group className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="t-caption order-last">
        {g.name && <span className="text-ink">{g.name}, {pct(g.u)} busy: </span>}
        {g.slots.toLocaleString("en-GB")} {g.kind}{g.slots === 1 ? "" : "s"}{g.each > 1 && `, ${g.each.toLocaleString("en-GB")} to a square`}
        {over && <span className="text-bad">. Full, and the line keeps growing</span>}
      </span>
      <span aria-hidden className="flex gap-[3px]">
        {Array.from({ length: g.shown }, (_, i) => (
          <span key={i} data-slot className={`relative size-3 overflow-hidden rounded-[2px] border ${over ? "border-bad" : "border-muted"}`}>
            <span className={`absolute inset-0 origin-bottom transition-transform duration-300 ease-out starting:scale-y-0 motion-reduce:transition-none ${over ? "bg-bad" : g.u >= 0.8 ? "bg-gold" : "bg-accent"}`} style={{ transform: `scaleY(${Math.min(1, Math.max(0, g.busy - i))})` }} />
          </span>
        ))}
        {g.waiting > 0 && <span className="ms-1.5 flex gap-[3px]">{Array.from({ length: g.waiting }, (_, i) => <span key={i} data-waiting className="size-3 rounded-full border border-dashed border-bad bg-[#fcefe8]" />)}</span>}
      </span>
    </span>
  );
}

export function Machines({ graph, testCase, nodes, labelOf }: { graph: DesignGraph; testCase: TestCase; nodes: NodeMetrics[]; labelOf: (id: string) => string }) {
  const rows = nodes.map((r) => ({ id: r.id, u: r.utilisation, groups: groupsOf(graph, testCase, r) })).filter((r) => r.groups.length).sort((a, b) => b.u - a.u);
  if (!rows.length) return null;
  return (
    <section aria-label="How busy each box is" className="@container">
      <h3 className="t-label">How busy each box is</h3>
      <p className="t-caption mt-0.5 max-w-[68ch]">A square is a work slot: one request being served. When every slot is full, new requests wait in line.</p>
      <ul className="mt-2">
        {rows.map(({ id, u, groups }) => (
          <li key={id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-t border-grid-fine py-2 @xl:grid-cols-[minmax(0,12rem)_4rem_minmax(0,1fr)]">
            <span className="t-ui truncate">{labelOf(id)}</span>
            <span className={`num text-end text-sm ${u > 1 ? "font-semibold text-bad" : u >= 0.8 ? "text-gold" : "text-ink"}`}>{pct(u)}</span>
            <span className="col-span-full grid gap-1.5 @xl:col-span-1">{groups.map((g, i) => <Slots key={i} g={g} />)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
