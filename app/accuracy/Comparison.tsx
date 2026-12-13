// The simulator beside real software (GH-118), from docs/accuracy.json.
import { num, range } from "@/src/workings/facts";
import type { Measured } from "@/src/workings/measured";

const PARTS = [
  { part: "service", title: "One operation on an idle server", line: "The catalogue's typical time, with its range, against what we measured. Each row says whose clock it was. Ours is a laptop with everything in memory, so a time under the range does not show that the range is wrong for production." },
  { part: "queueing", title: "One box under a rising load", line: "The same box given more and more requests. The simulator starts from the measured service time, so this tests how it handles waiting. Near full, much of the slowest measured time is our own test machine pausing." },
  { part: "rate", title: "The most it can take", line: "Senders that each wait for a reply before sending again, so this is a limit and not a usual load." },
] as const;

// Which way the simulator misses: "40% over" means it says slower than the real thing.
export const offBy = (simulated: number, measured: number) => {
  const pct = Math.round((simulated / measured - 1) * 100);
  return pct === 0 ? "0%" : `${Math.abs(pct).toLocaleString("en-GB")}% ${pct > 0 ? "over" : "under"}`;
};

export function Comparison({ measured }: { measured: Measured }) {
  return (
    <>
      <p>Measured on {measured.measuredOn}, on {measured.machine}.</p>
      {PARTS.map(({ part, title, line }) => {
        const rows = measured.rows.filter((r) => r.part === part);
        return rows.length > 0 && (
          <div key={part} className="grid min-w-0 gap-2">
            <h3 className="t-title">{title}</h3>
            <p className="t-ui max-w-[68ch]">{line}</p>
            <div className="overflow-x-auto rounded-[10px] border border-grid-major" tabIndex={0} role="region" aria-label={title}>
              <table className="t-ui w-full border-collapse max-sm:text-[13px]">
                <thead>
                  <tr className="border-b border-grid-major text-left">
                    <th scope="col" className="px-2 py-2 font-semibold sm:px-3">What</th>
                    {["Simulated", "Measured", "Simulator is"].map((h) => <th key={h} scope="col" className="px-2 py-2 text-right font-semibold sm:px-3">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={`${r.component} ${r.metric}`} className="border-b border-grid-fine last:border-0">
                      <th scope="row" className="px-2 py-2 text-left font-normal sm:px-3">{r.component}, {r.metric}</th>
                      <td className="num px-2 py-2 text-right sm:px-3">{num(r.simulated)} {r.unit}{r.range && ` (${range(r.range)})`}</td>
                      <td className="num px-2 py-2 text-right sm:px-3">{num(r.measured)} {r.unit}</td>
                      <td className="num px-2 py-2 text-right sm:px-3">{offBy(r.simulated, r.measured)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </>
  );
}
