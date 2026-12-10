"use client";
// "Predict the p99" (GH-64): no board. A guess per load case on GH-58's log slider, then the start
// design is run and each guess is set beside the real p99 and the mean. The gap between the mean and
// the p99 is the lesson, so both are drawn.
import { useState, type ReactNode } from "react";
import type { Problem } from "@/src/contracts";
import type { Terms } from "@/src/explainer/parse";
import type { PredictRow } from "@/src/problems/questions";
import { ms, msToSlider, sliderToMs } from "@/src/scenario/runs";
import { useAttempt, variantLine } from "./attempts";
import { Prose } from "./Prose";
import { useAsk, type Ask } from "./questionClient";
import { variant } from "@/src/problems/variant";
import { ExplainBack } from "./Tutor";

// Off by more than three times either way, as GH-58 counts a big miss.
export const farOff = (r: PredictRow) => r.guess !== undefined && (r.actual / r.guess > 3 || r.guess / r.actual > 3);

const START_MS = 50;

// `fix` is the board for the problem's second half (change the design so the tail fits), opened once
// the guesses have been run so the prediction comes first.
export function PredictQuestion({ problem, terms, ask: injected, fix }: { problem: Problem; terms: Terms; ask?: Ask; fix?: ReactNode }) {
  const own = useAsk();
  const ask = injected ?? own;
  const { values, record } = useAttempt(problem);
  const bands = problem.predict?.bands ?? [];
  const label = (id: string) => problem.testCases.find((t) => t.id === id)?.label ?? id;
  const [t, setT] = useState<Record<string, number>>(() => Object.fromEntries(bands.map((b) => [b.testCase, msToSlider(START_MS)])));
  const [rows, setRows] = useState<PredictRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ran, setRan] = useState(false);
  const op = problem.predict?.op?.replaceAll("_", " ");
  const line = variantLine(problem, values);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const guesses = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, sliderToMs(v)]));
      const { rows } = await ask({ kind: "predict", problem, guesses, values });
      setRows(rows);
      setRan(true);
      record(rows.every((r) => r.inBand));
    } catch (e) {
      setError(e instanceof Error ? e.message : "The run failed.");
    } finally {
      setBusy(false);
    }
  }

  const hits = rows?.filter((r) => r.inBand).length ?? 0;
  // The tutor checks a missed guess on the problem's main load, the first test case.
  const main = rows?.find((r) => r.testCase === problem.testCases[0]?.id);
  const start = variant(problem, values).start;
  return (
    // min-w-0 throughout: the results table scrolls in its own box instead of widening the page.
    <div className="grid min-w-0 gap-6">
      {line && <p className="t-ui rounded-[10px] border border-accent bg-paper p-3">{line}</p>}
      <section aria-labelledby="predict-title" className="min-w-0 rounded-[10px] border border-grid-major bg-paper p-4 sm:p-6">
        <h2 id="predict-title" className="t-h3">Your guesses</h2>
        <p className="t-ui mt-1 text-muted">Guess the p99{op ? ` for ${op}` : ""} at each load: the time the slowest 1 in 100 requests take. The slider is on a log scale.</p>
        <ul className="mt-4 grid gap-5">
          {bands.map((b) => {
            const v = sliderToMs(t[b.testCase]);
            return (
              <li key={b.testCase}>
                <label className="grid gap-1">
                  <span className="t-ui flex flex-wrap justify-between gap-x-3">
                    <span>{label(b.testCase)}</span>
                    <output className="num font-semibold">{ms(v)}</output>
                  </span>
                  <input
                    type="range" min={0} max={1} step={0.005} value={t[b.testCase]} disabled={busy}
                    onChange={(e) => { setT((x) => ({ ...x, [b.testCase]: Number(e.target.value) })); setRows(null); }}
                    aria-valuetext={ms(v)}
                    className="min-h-11 w-full accent-[#004add]"
                  />
                  <span className="t-caption flex justify-between" aria-hidden><span>1 ms</span><span>100 ms</span><span>10 s</span></span>
                </label>
              </li>
            );
          })}
        </ul>
        <button type="button" onClick={run} disabled={busy} className="mt-4 min-h-11 rounded-lg bg-accent px-5 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50">
          {busy ? "Running" : rows ? "Run again" : "Run"}
        </button>
      </section>

      <div aria-live="polite" className="grid min-w-0 gap-4">
        {error && <p role="alert" className="t-ui text-bad">{error}</p>}
        {rows && !busy && (
          <section aria-labelledby="predict-result" className="min-w-0 rounded-[10px] border-[1.5px] border-ink bg-paper p-4 sm:p-6">
            <h2 id="predict-result" className="t-h3">How close you were</h2>
            <p className={`t-ui mt-1 font-semibold ${hits === rows.length ? "text-good" : "text-bad"}`}>
              {hits === rows.length ? "Every guess was in range." : `${hits} of ${rows.length} guesses in range.`}
            </p>
            <PredictChart rows={rows} />
            <div className="mt-4 overflow-x-auto">
              <table className="t-ui w-full min-w-[30rem] text-left">
                <caption className="sr-only">Your guess, the simulated p99 and the mean at each load</caption>
                <thead className="t-label">
                  <tr><th className="py-2 pe-3">Load</th><th className="pe-3">Your guess</th><th className="pe-3">p99</th><th className="pe-3">Mean</th><th>In range?</th></tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.testCase} className="border-t border-grid-major">
                      <td className="py-2 pe-3">{r.label}</td>
                      <td className="num pe-3">{r.guess === undefined ? "none" : ms(r.guess)}</td>
                      <td className="num pe-3 font-semibold">{ms(r.actual)}</td>
                      <td className="num pe-3">{ms(r.meanMs)}</td>
                      <td className={r.inBand ? "text-good" : "text-bad"}>{r.inBand ? "Yes" : `No: ${ms(r.band.low)} to ${ms(r.band.high)} counts`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="t-body mt-4 max-w-[68ch]">
              <Prose md={lesson(rows)} terms={terms} />
            </div>
          </section>
        )}
        {rows && !busy && main && farOff(main) && start && (
          <ExplainBack key={JSON.stringify(rows.map((r) => r.guess))} problemId={problem.id} trigger="prediction_missed" design={{ graph: start }} values={values} prediction={{ ...(problem.predict?.op ? { op: problem.predict.op } : {}), p99Ms: main.guess! }} terms={terms} />
        )}
      </div>

      {fix && ran && (
        <section aria-labelledby="fix-title" className="grid min-w-0 gap-4">
          <div>
            <h2 id="fix-title" className="t-h3">Now fix it</h2>
            <p className="t-ui mt-1 text-muted">Change the design so the p99 stays under the limit at the busiest load, then run it.</p>
          </div>
          {fix}
        </section>
      )}
    </div>
  );
}

// The lesson, from the numbers: how far the p99 is from the mean at the busiest load.
export function lesson(rows: PredictRow[]): string {
  const last = rows[rows.length - 1];
  const first = rows[0];
  const ratio = (r: PredictRow) => Math.round((r.actual / Math.max(r.meanMs, 0.1)) * 10) / 10;
  return `At ${last.label.toLowerCase()} the mean was ${ms(last.meanMs)} but the p99 was ${ms(last.actual)}, ${ratio(last)} times the mean${rows.length > 1 ? `; at ${first.label.toLowerCase()} it was ${ratio(first)} times` : ""}. The mean hides the queue: as load nears capacity, the slowest requests wait behind ever longer queues, and the tail grows much faster than the average.`;
}

// Each load on one log axis: the range that counts (shaded), the mean (open circle), the p99 (dot)
// and your guess (tick). The table below has the same numbers for screen readers.
function PredictChart({ rows }: { rows: PredictRow[] }) {
  const all = rows.flatMap((r) => [r.actual, r.meanMs, r.band.low, r.band.high, ...(r.guess ? [r.guess] : [])]).filter((v) => v > 0);
  const lo = Math.log10(Math.max(0.5, Math.min(...all) / 1.5));
  const hi = Math.log10(Math.max(...all) * 1.5);
  const W = 600, L = 8, R = 8, ROW = 34, TOP = 8;
  const x = (v: number) => L + ((Math.log10(Math.max(v, 0.01)) - lo) / (hi - lo)) * (W - L - R);
  const ticks = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000].filter((v) => Math.log10(v) >= lo && Math.log10(v) <= hi);
  const H = TOP + rows.length * ROW + 18;
  return (
    <figure className="mt-4" aria-hidden>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="presentation">
        {ticks.map((v) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={TOP} y2={H - 16} stroke="var(--grid-major)" strokeWidth={1} />
            <text x={x(v)} y={H - 4} fontSize={11} textAnchor="middle" fill="var(--muted)">{ms(v)}</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const y = TOP + i * ROW + ROW / 2;
          return (
            <g key={r.testCase}>
              <rect x={x(r.band.low)} y={y - 9} width={x(r.band.high) - x(r.band.low)} height={18} fill="var(--accent)" opacity={0.12} rx={3} />
              <line x1={x(r.meanMs)} x2={x(r.actual)} y1={y} y2={y} stroke="var(--ink)" strokeWidth={1.5} />
              <circle cx={x(r.meanMs)} cy={y} r={5} fill="var(--paper)" stroke="var(--ink)" strokeWidth={1.5} />
              <circle cx={x(r.actual)} cy={y} r={5} fill="var(--ink)" />
              {r.guess !== undefined && <line x1={x(r.guess)} x2={x(r.guess)} y1={y - 11} y2={y + 11} stroke={r.inBand ? "var(--good)" : "var(--bad)"} strokeWidth={3} />}
            </g>
          );
        })}
      </svg>
      <figcaption className="t-caption mt-1 flex flex-wrap gap-x-4 gap-y-1">
        <span>One row per load, top to bottom.</span>
        <span>○ mean</span><span>● p99</span><span>| your guess</span><span>shaded: the range that counts</span>
      </figcaption>
    </figure>
  );
}
