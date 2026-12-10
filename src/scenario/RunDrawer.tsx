"use client";
import { useEffect, useRef, useState } from "react";
import type { DesignGraph, SimResult, TestCase } from "@/src/contracts";
import { BreakIt } from "./BreakIt";
import { ErrorNotice } from "./Notice";
import { checkRunnable, friendlyWarnings } from "./runCheck";
import { RunResults, Verdict } from "./RunResults";
import { createSimClient, type SimClient } from "./simClient";
import type { ScenarioView } from "./view";

// 20 shortened runs keep a full comparison to a few seconds; the engine scales the window to the request budget.
const RUNS = 20;
const OPTS = { runs: RUNS, maxRequests: 4000 };

// Whether the results are folded away, kept in the browser like the board's side panels (panels.ts).
export const DRAWER_KEY = "sdm:run-results-collapsed";
function loadOpen(): boolean {
  try {
    return window.localStorage.getItem(DRAWER_KEY) !== "true";
  } catch {
    return true;
  }
}
function saveOpen(open: boolean) {
  try {
    window.localStorage.setItem(DRAWER_KEY, String(!open));
  } catch {
    // A full or blocked store only loses the preference.
  }
}

export function RunDrawer({ scenario, graph, onBottleneck, labelOf = (id) => id, boardWarnings }: { scenario: ScenarioView; graph: DesignGraph; onBottleneck: (nodeId: string | null) => void; labelOf?: (nodeId: string) => string; boardWarnings?: string[] }) {
  const [caseId, setCaseId] = useState(scenario.testCases[0].id);
  const [state, setState] = useState<{ mine: SimResult; refs: SimResult[]; graph: DesignGraph } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [open, setOpen] = useState(loadOpen);
  const sim = useRef<SimClient | null>(null);

  function show(next: boolean) {
    setOpen(next);
    saveOpen(next);
  }

  useEffect(() => {
    sim.current = createSimClient(() => new Worker(new URL("../sim/worker.ts", import.meta.url), { type: "module" }));
    return () => sim.current?.dispose();
  }, []);

  async function run() {
    show(true);
    const tc = scenario.testCases.find((t) => t.id === caseId)!;
    const verdict = checkRunnable(graph, labelOf);
    if (!verdict.ok) { setRefusal(verdict.message); return; }
    setRefusal(null);
    setBusy(true);
    setError(null);
    try {
      const opts = OPTS;
      const mine = await sim.current!.run<SimResult>({ kind: "monte_carlo", graph, testCase: tc, opts });
      const refs: SimResult[] = [];
      for (const r of scenario.references) refs.push(await sim.current!.run<SimResult>({ kind: "monte_carlo", graph: r.graph, testCase: tc, opts }));
      setState({ mine, refs, graph }); // the graph that ran: probes compare against it, not later edits
      onBottleneck(mine.nodes.find((n) => n.bottleneck)?.id ?? null);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const tcNow = scenario.testCases.find((t) => t.id === caseId)!;
  // A probe reruns this design with the same client and budget as the plain run.
  const runProbe = (g: DesignGraph, tc: TestCase) => sim.current!.run<SimResult>({ kind: "monte_carlo", graph: g, testCase: tc, opts: OPTS });
  const warnings = state ? friendlyWarnings(state.mine.warnings, graph, labelOf) : [];
  return (
    <section aria-label="Run results" className="max-h-[50%] shrink-0 sm:max-h-[max(14rem,calc(100%-32rem))] overflow-y-auto border-t border-[#004add] bg-white p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <select aria-label="Test case" value={caseId} onChange={(e) => { setCaseId(e.target.value); setState(null); setRefusal(null); onBottleneck(null); }} className="w-full min-w-0 max-w-full border border-neutral-300 bg-white px-2 py-2 text-base sm:w-0 sm:min-w-40 sm:flex-1 sm:py-1.5 sm:text-sm">
          {scenario.testCases.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <div className="flex gap-3 sm:contents">
          <button type="button" onClick={run} disabled={busy} className="min-h-11 flex-1 bg-[#004add] px-4 py-2 text-base text-white disabled:opacity-50 sm:flex-none sm:py-1.5 sm:text-sm">{busy ? `Running ${RUNS} simulations` : "Run my design"}</button>
          <button type="button" aria-expanded={open} aria-controls="run-results-body" onClick={() => show(!open)} className="min-h-11 shrink-0 border border-neutral-300 bg-white px-3 text-sm text-[#004add] sm:min-h-9 sm:pointer-coarse:min-h-11">{open ? "Hide results" : "Show results"}</button>
        </div>
      </div>
      {!open && state && <Verdict mine={state.mine} />}
      <div id="run-results-body" hidden={!open}>
        {refusal && <p role="status" className="mt-2 border-l-4 border-orange-700 bg-orange-50 px-3 py-2 text-sm text-orange-900">{refusal}</p>}
        {error !== null && <p role="alert" className="mt-2 text-sm text-orange-800">{error instanceof Error ? error.message : "The run failed."}</p>}
        {state && <div className="mt-3"><RunResults mine={state.mine} refs={state.refs} testCaseLabel={tcNow.label} checks={tcNow.invariants} boardWarnings={boardWarnings} labelOf={labelOf} /></div>}
        {warnings.length === 1 && <p className="mt-2 text-xs text-neutral-600">{warnings[0]}</p>}
        {warnings.length > 1 && (
          <details className="mt-2 text-xs text-neutral-600">
            <summary className="cursor-pointer py-1">{warnings[0]} (and {warnings.length - 1} more)</summary>
            <ul className="list-disc pl-5">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          </details>
        )}
        {state && scenario.grading === "sim" && <BreakIt key={`${state.mine.graphHash}:${state.mine.testCaseId}`} probes={scenario.probes ?? []} graph={state.graph} testCase={tcNow} before={state.mine} run={runProbe} labelOf={labelOf} />}
        {state && <p className="mt-2 text-xs text-neutral-600">Rankings between designs are reliable; absolute numbers are within roughly 20 to 50%.</p>}
        {error !== null && !(error instanceof Error) && <ErrorNotice error={error} />}
      </div>
    </section>
  );
}
