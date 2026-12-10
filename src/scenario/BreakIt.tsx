"use client";
// "Break it" (GH-57): after a run, rerun the learner's own design with one thing broken and show
// before and after side by side. Probes target component types, so only the ones whose targets are
// on the board can run; the others say what is missing.
import { useState } from "react";
import type { DesignGraph, SimResult, TestCase } from "@/src/contracts";
import { citation } from "@/src/explainer/parse";
import { applyProbe, downNodes, missingTargets } from "@/src/sim/probe";
import { TYPE_LABEL } from "./componentMeta";
import { ms, probeReport, ratePct, type ProbeReport } from "./runs";
import type { ViewProbe } from "./view";

export type ProbeRun = { probe: ViewProbe; report: ProbeReport };

type Props = {
  probes: ViewProbe[];
  graph: DesignGraph;
  testCase: TestCase;
  before: SimResult; // the plain run of this design on this test case
  run: (graph: DesignGraph, testCase: TestCase) => Promise<SimResult>;
  labelOf?: (nodeId: string) => string;
  // Asked before each probe runs (GH-58 puts the predict step here); false cancels the run.
  beforeRun?: (probe: ViewProbe) => Promise<boolean>;
  // Called with each finished probe so the drawer can show predictions against it.
  onResult?: (run: ProbeRun, after: SimResult) => void;
  children?: (run: ProbeRun) => React.ReactNode; // extra rows inside a result (GH-58's guess row)
  prompt?: React.ReactNode; // shown under the buttons while a probe waits on it (GH-58's guesses)
  locked?: boolean; // every probe off, e.g. while a guess is being made
};

const pct = (u: number) => `${Math.round(u * 100)}%`;

export function BreakIt({ probes, graph, testCase, before, run, labelOf = (id) => id, beforeRun, onResult, children, prompt, locked = false }: Props) {
  const [runs, setRuns] = useState<ProbeRun[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (probes.length === 0) return null;

  async function start(probe: ViewProbe) {
    if (beforeRun && !(await beforeRun(probe))) return;
    setBusy(probe.id);
    setError(null);
    try {
      // The contract's Probe carries a PageRef; the view drops its page, which applyProbe never reads.
      const p = applyProbe(graph, testCase, probe as Parameters<typeof applyProbe>[2]);
      const after = await run(p.graph, p.testCase);
      const done = { probe, report: probeReport(before, after, labelOf, downNodes(graph, probe as Parameters<typeof downNodes>[1])) };
      setRuns((rs) => [done, ...rs.filter((r) => r.probe.id !== probe.id)]);
      onResult?.(done, after);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The probe run failed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="break-it-title" className="mt-4 border-t border-neutral-200 pt-3">
      <h3 id="break-it-title" className="text-sm font-semibold">Break it</h3>
      <p className="mt-0.5 text-xs text-neutral-600">Rerun your design with one thing going wrong, then compare.</p>
      <ul className="mt-2 flex flex-wrap gap-2" aria-label="Probes">
        {probes.map((p) => {
          const missing = missingTargets(graph, p as Parameters<typeof missingTargets>[1]);
          const why = missing.length ? `No ${missing.map((t) => TYPE_LABEL[t].toLowerCase()).join(" or ")} on your board` : null;
          const hint = `probe-why-${p.id}`;
          return (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => start(p)}
                disabled={!!why || busy !== null || locked}
                aria-describedby={why ? hint : undefined}
                className="flex min-h-11 flex-col items-start border border-[#004add] bg-white px-3 py-1.5 text-left text-sm text-[#004add] hover:bg-[#004add]/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004add] disabled:cursor-not-allowed disabled:border-neutral-300 disabled:text-neutral-500 disabled:hover:bg-white"
              >
                <span>{busy === p.id ? `${p.label}: running` : p.label}</span>
                {why && <span id={hint} className="text-xs text-neutral-600">{why}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {prompt}
      {error && <p role="alert" className="mt-2 text-sm text-orange-800">{error}</p>}
      <div aria-live="polite">
        {runs.map((r) => <ProbeResult key={r.probe.id} run={r} labelOf={labelOf} extra={children?.(r)} />)}
      </div>
    </section>
  );
}

function ProbeResult({ run: { probe, report }, labelOf, extra }: { run: ProbeRun; labelOf: (id: string) => string; extra?: React.ReactNode }) {
  const { before: b, after: a, flips } = report;
  const broke = flips.filter((f) => !f.now).length;
  const fixed = flips.length - broke;
  const sum = broke ? `${broke} ${broke === 1 ? "check" : "checks"} now ${broke === 1 ? "fails" : "fail"}` : fixed ? `${fixed} now ${fixed === 1 ? "passes" : "pass"}` : "no check changed";
  const rows: [string, string, string][] = [
    ["p99, slowest operation", ms(b.p99Ms), ms(a.p99Ms)],
    ["Error rate", ratePct(b.errorRate), ratePct(a.errorRate)],
    ["Busiest part", b.busiest ? `${labelOf(b.busiest.id)}, ${pct(b.busiest.utilisation)}` : "n/a", a.busiest ? `${labelOf(a.busiest.id)}, ${pct(a.busiest.utilisation)}` : "n/a"],
  ];
  return (
    <details open className="mt-3 border border-neutral-300 bg-white">
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-2 px-3 py-2 text-sm">
        <span className="font-medium">{probe.label}</span>
        <span className={broke ? "text-orange-800" : "text-neutral-600"}>{sum}</span>
      </summary>
      <div className="border-t border-neutral-200 px-3 pb-3 pt-2">
        {extra}
        <p className="text-sm font-medium">{report.line}</p>
        <table className="mt-2 w-full max-w-xl text-left text-[13px] sm:text-sm">
          <caption className="sr-only">Your design before and after: {probe.label}</caption>
          <thead>
            <tr className="text-xs text-neutral-600">
              <th scope="col" className="py-1 pr-2 font-normal"><span className="sr-only">Measure</span></th>
              <th scope="col" className="py-1 pr-2 font-normal">Before</th>
              <th scope="col" className="py-1 font-normal">After</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([k, x, y]) => (
              <tr key={k} className="border-t border-neutral-100">
                <th scope="row" className="py-1 pr-2 font-normal text-neutral-700">{k}</th>
                {/* Numbers in mono like the run results; the busiest part is a name, so it stays in the text face. */}
                <td className={`py-1 pr-2 tabular-nums ${k === "Busiest part" ? "" : "whitespace-nowrap font-mono"}`}>{x}</td>
                <td className={`py-1 tabular-nums ${k === "Busiest part" ? "" : "whitespace-nowrap font-mono"}`}>{y}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {flips.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1 text-[13px] sm:text-sm" aria-label="Checks that changed">
            {flips.map((f) => (
              <li key={f.id} className={f.now ? "text-green-800" : "text-orange-800"}>
                <span aria-hidden>{f.now ? "✓ " : "✗ "}</span>{f.label.replaceAll("_", " ")}: {f.now ? "failed before, passes now" : "passed before, fails now"}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-sm text-neutral-800">{probe.lessonMd}</p>
        {probe.ref && <p className="mt-1 text-xs text-neutral-600">{citation({ ...probe.ref, section: probe.ref.section ?? "" })}</p>}
      </div>
    </details>
  );
}
