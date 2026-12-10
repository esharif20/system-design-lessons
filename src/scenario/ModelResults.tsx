// Results for a scenario graded by model (ADR 0009): requirement rows in the pass/fail style of the
// simulator's checks, the counts of your data model beside each reference's, and the scenario's
// charts. Every count rests on example sizes of ours; the page says so where the numbers are.
import type { CountMetric, GradeResponse, OpCounts, ScenarioPublic } from "@/src/contracts";
import { conceptIn, type Revisit } from "@/src/explainer/links";
import { RevisitLink } from "@/src/explainer/Revisit";
import { countCosts, countSeries } from "@/src/sim/counts";
import { grouped } from "./runs";

type ModelGrade = NonNullable<GradeResponse["code"]["model"]>;
// Only what these views read, so the page can pass its scenario view with the revealed references.
export type ModelScenario = Pick<ScenarioPublic, "workload" | "domain" | "charts"> & {
  revisit?: Revisit[];
  referenceSolutions: { rank: number; title: string; model?: ScenarioPublic["referenceSolutions"][number]["model"] }[];
};

export const METRIC_LABEL: Record<CountMetric, string> = {
  lookups: "Records looked up",
  roundTrips: "Round trips",
  copiesUpdated: "Records rewritten",
  joinDepth: "Join depth",
  hops: "Graph hops",
};
const METRICS = Object.keys(METRIC_LABEL) as CountMetric[];
// Fan-outs make fractional averages; one decimal place is plenty, and whole numbers stay whole.
const num = (n: number) => (Number.isInteger(n) ? grouped(n) : n.toLocaleString("en-GB", { maximumFractionDigits: 1 }));

export const OURS_NOTE = "Counts use example sizes of ours, not figures from the book.";

function Requirements({ rows, revisit = [] }: { rows: ModelGrade["requirements"]; revisit?: Revisit[] }) {
  const passed = rows.filter((r) => r.pass).length;
  const sorted = [...rows].sort((a, b) => Number(a.pass) - Number(b.pass)); // failures first
  return (
    <section aria-labelledby="req-heading">
      <h3 id="req-heading" className="text-sm font-medium">Requirements</h3>
      {rows.length === 0 ? (
        <p className="mt-1 text-lg font-semibold text-neutral-700">No requirements on this scenario</p>
      ) : passed === rows.length ? (
        <p className="mt-1 text-lg font-semibold text-green-800"><span aria-hidden>✓ </span>Met: {passed} of {rows.length} requirements</p>
      ) : (
        <p className="mt-1 text-lg font-semibold text-orange-800"><span aria-hidden>✗ </span>Not yet: {rows.length - passed} of {rows.length} requirements</p>
      )}
      <ul className="mt-2 space-y-2" aria-label="Requirement checks">
        {sorted.map((r) => (
          <li key={r.id} className={`flex min-h-11 items-start gap-2 border border-l-4 px-3 py-2 text-[13px] sm:text-sm ${r.pass ? "border-green-700 bg-green-50 text-green-900" : "border-orange-700 bg-orange-50 text-orange-900"}`}>
            <span aria-hidden className="font-semibold">{r.pass ? "✓" : "✗"}</span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span>{r.check}</span>
              {r.critique && <span className="text-xs opacity-90">{r.critique}</span>}
              {!r.pass && (() => { const link = conceptIn(`${r.check} ${r.critique ?? ""}`, revisit); return link && <RevisitLink link={link} />; })()}
            </span>
            <span className="shrink-0 text-xs font-semibold">
              {r.pass ? "Met" : "Not yet"}
              <span className="block font-normal opacity-80">{r.by === "code" ? "by code" : "by AI, unvalidated"}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Only the metrics that are non-zero somewhere: a document scenario has no graph hops to show.
export function CountsTable({ mine, refs }: { mine: OpCounts[]; refs: { title: string; counts: OpCounts[] }[] }) {
  const all = [mine, ...refs.map((r) => r.counts)].flat();
  const shown = METRICS.filter((m) => all.some((c) => c[m] > 0));
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[28rem] border-collapse text-[13px] sm:text-sm">
        <caption className="sr-only">Counts per operation: your data model and the references</caption>
        <thead>
          <tr className="border-b border-neutral-300 text-left">
            <th scope="col" className="py-1 pr-2 font-medium">Operation</th>
            <th scope="col" className="py-1 pr-2 font-medium">Design</th>
            {shown.map((m) => <th key={m} scope="col" className="py-1 pr-2 text-right font-medium">{METRIC_LABEL[m]}</th>)}
          </tr>
        </thead>
        <tbody>
          {mine.map((c) => {
            const rows = [{ title: "Yours", counts: c, me: true }, ...refs.map((r) => ({ title: r.title, counts: r.counts.find((x) => x.op === c.op)!, me: false }))];
            return rows.map((row, k) => (
              <tr key={`${c.op}-${k}`} className={k === rows.length - 1 ? "border-b border-neutral-200" : ""}>
                {k === 0 && (
                  <th scope="rowgroup" rowSpan={rows.length} className="py-1 pr-2 text-left align-top font-normal">
                    {c.label}
                    <span className="block text-xs text-neutral-500">{num(c.perSecond)} a second</span>
                  </th>
                )}
                <td className={`py-1 pr-2 ${row.me ? "font-semibold text-[#004add]" : "text-neutral-700"}`}>{row.title}</td>
                {row.counts.error ? (
                  <td colSpan={shown.length} className="py-1 pr-2 text-orange-800">Cannot answer: {row.counts.error}</td>
                ) : (
                  shown.map((m) => <td key={m} className="py-1 pr-2 text-right font-mono tabular-nums">{num(row.counts[m])}</td>)
                )}
              </tr>
            ));
          })}
        </tbody>
      </table>
    </div>
  );
}

// A small line chart: one line per design, x on a log scale when the range spans a factor of 100.
function Chart({ title, xLabel, series }: { title: string; xLabel: string; series: { name: string; me: boolean; points: { x: number; y: number | null }[] }[] }) {
  const W = 320, H = 160, L = 44, B = 28, T = 8, R = 8;
  const xs = series[0]?.points.map((p) => p.x) ?? [];
  const ys = series.flatMap((s) => s.points.map((p) => p.y)).filter((y): y is number => y !== null);
  if (xs.length < 2 || ys.length === 0) return null;
  const log = xs[xs.length - 1] / xs[0] >= 100;
  const fx = (x: number) => (log ? Math.log10(x) : x);
  const [x0, x1] = [fx(xs[0]), fx(xs[xs.length - 1])];
  const yMax = Math.max(1, ...ys);
  const px = (x: number) => L + ((fx(x) - x0) / (x1 - x0)) * (W - L - R);
  const py = (y: number) => T + (1 - y / yMax) * (H - T - B);
  return (
    <figure className="mt-3">
      <figcaption className="text-sm font-medium">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full max-w-md" role="img" aria-label={`${title}: ${series.map((s) => `${s.name} ${s.points.map((p) => (p.y === null ? "n/a" : num(p.y))).join(", ")}`).join("; ")}`}>
        <line x1={L} y1={H - B} x2={W - R} y2={H - B} stroke="#a3a3a3" />
        <line x1={L} y1={T} x2={L} y2={H - B} stroke="#a3a3a3" />
        <text x={L - 4} y={T + 4} textAnchor="end" fontSize="10" fill="#525252">{num(yMax)}</text>
        <text x={L - 4} y={H - B} textAnchor="end" fontSize="10" fill="#525252">0</text>
        {xs.map((x) => <text key={x} x={px(x)} y={H - B + 12} textAnchor="middle" fontSize="10" fill="#525252">{num(x)}</text>)}
        <text x={(L + W - R) / 2} y={H - 2} textAnchor="middle" fontSize="10" fill="#525252">{xLabel}</text>
        {series.map((s) => {
          const pts = s.points.filter((p) => p.y !== null).map((p) => `${px(p.x)},${py(p.y!)}`).join(" ");
          return <polyline key={s.name} points={pts} fill="none" stroke={s.me ? "#004add" : "#737373"} strokeWidth={s.me ? 2.5 : 1.5} strokeDasharray={s.me ? undefined : "4 3"} />;
        })}
      </svg>
      {series.some((s) => !s.me) && <p className="text-xs text-neutral-600">Blue: your design. Grey dashed: {series.filter((s) => !s.me).map((s) => s.name).join(", ")}.</p>}
    </figure>
  );
}

// One chart per entry in the scenario's `charts`: an operation's count across a range of depths or sizes.
export function CountCharts({ scenario, mine, refs }: { scenario: Pick<ModelScenario, "workload" | "charts" | "domain">; mine?: Parameters<typeof countCosts>[0] | null; refs: { title: string; model: Parameters<typeof countCosts>[0] }[] }) {
  return (scenario.charts ?? []).map((ch) => {
    const op = scenario.workload?.find((o) => o.id === ch.op);
    if (!op) return null;
    const line = (name: string, me: boolean, m: Parameters<typeof countSeries>[0]) => ({ name, me, points: countSeries(m, op, ch.axis, ch.xs).map((p) => ({ x: p.x, y: p.counts ? p.counts[ch.metric] : null })) });
    const series = [...(mine ? [line("Yours", true, mine)] : []), ...refs.map((r) => line(r.title, false, r.model))];
    const axis = ch.axis;
    const xLabel = axis.kind === "depth" ? "Depth" : `${scenario.domain?.entities.find((e) => e.id === axis.entity)?.label ?? axis.entity} records`;
    return <Chart key={`${ch.op}-${ch.metric}`} title={`${op.label}: ${METRIC_LABEL[ch.metric].toLowerCase()}`} xLabel={xLabel} series={series} />;
  });
}

// `scenario` adds the references and charts; without it only your counts and requirements show.
// `mine` is your submitted model, for the charts (the grade carries counts, not the model).
export function ModelResults({ model, scenario, mine }: { model: ModelGrade; scenario?: ModelScenario; mine?: Parameters<typeof countCosts>[0] | null }) {
  const workload = scenario?.workload ?? [];
  const refs = [...(scenario?.referenceSolutions ?? [])].sort((a, b) => b.rank - a.rank).flatMap((r) => (r.model ? [{ title: r.title, model: r.model, counts: countCosts(r.model, workload) }] : []));
  return (
    <div className="space-y-5">
      <Requirements rows={model.requirements} revisit={scenario?.revisit} />
      <section aria-labelledby="counts-heading">
        <h3 id="counts-heading" className="text-sm font-medium">What each operation costs</h3>
        <p className="mt-1 text-xs text-neutral-600">{OURS_NOTE}</p>
        {model.gaps.length > 0 && (
          <ul className="mt-2 space-y-1 text-[13px] text-orange-800" aria-label="Where your model departs from the scenario">
            {model.gaps.map((g) => <li key={g}>{g}</li>)}
          </ul>
        )}
        <div className="mt-2"><CountsTable mine={model.counts} refs={refs} /></div>
        {scenario && <CountCharts scenario={scenario} mine={mine} refs={refs} />}
      </section>
    </div>
  );
}

// While designing: your model's counts as you change it, and what is still to choose. References
// stay hidden until you submit.
export function LiveCounts({ model, scenario, warnings }: { model: Parameters<typeof countCosts>[0] | null; scenario: Pick<ScenarioPublic, "workload">; warnings: string[] }) {
  return (
    <section aria-labelledby="live-counts" className="space-y-2">
      <h3 id="live-counts" className="text-sm font-medium">Your model&rsquo;s costs so far</h3>
      {warnings.length > 0 && (
        <ul className="space-y-1 text-[13px] text-orange-800" aria-label="Still to choose">
          {warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}
      {model ? <CountsTable mine={countCosts(model, scenario.workload ?? [])} refs={[]} /> : <p className="text-sm text-neutral-600">Put an entity in a database to see counts.</p>}
      <p className="text-xs text-neutral-600">{OURS_NOTE}</p>
    </section>
  );
}

