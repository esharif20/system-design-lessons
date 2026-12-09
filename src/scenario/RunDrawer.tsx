"use client";
import { useEffect, useRef, useState } from "react";
import type { DesignGraph, SimResult } from "@/src/contracts";
import { ErrorNotice } from "./Notice";
import { RunResults } from "./RunResults";
import { createSimClient, type SimClient } from "./simClient";
import type { ScenarioView } from "./view";

// 20 shortened runs keep a full comparison to a few seconds; the engine scales the window to the request budget.
const RUNS = 20;

export function RunDrawer({ scenario, graph, onBottleneck }: { scenario: ScenarioView; graph: DesignGraph; onBottleneck: (nodeId: string | null) => void }) {
  const [caseId, setCaseId] = useState(scenario.testCases[0].id);
  const [state, setState] = useState<{ mine: SimResult; refs: SimResult[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const sim = useRef<SimClient | null>(null);

  useEffect(() => {
    sim.current = createSimClient(() => new Worker(new URL("../sim/worker.ts", import.meta.url), { type: "module" }));
    return () => sim.current?.dispose();
  }, []);

  async function run() {
    const tc = scenario.testCases.find((t) => t.id === caseId)!;
    setBusy(true);
    setError(null);
    try {
      const opts = { runs: RUNS, maxRequests: 4000 };
      const mine = await sim.current!.run<SimResult>({ kind: "monte_carlo", graph, testCase: tc, opts });
      const refs: SimResult[] = [];
      for (const r of scenario.references) refs.push(await sim.current!.run<SimResult>({ kind: "monte_carlo", graph: r.graph, testCase: tc, opts }));
      setState({ mine, refs });
      onBottleneck(mine.nodes.find((n) => n.bottleneck)?.id ?? null);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const empty = graph.nodes.length === 0;
  return (
    <section aria-label="Run results" className="absolute inset-x-0 bottom-0 z-10 max-h-[55%] overflow-y-auto border-t border-[#004add] bg-white/95 p-4 backdrop-blur-sm">
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Test case" value={caseId} onChange={(e) => { setCaseId(e.target.value); setState(null); onBottleneck(null); }} className="border border-neutral-300 bg-white px-2 py-1.5 text-sm">
          {scenario.testCases.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <button type="button" onClick={run} disabled={busy || empty} className="bg-[#004add] px-4 py-1.5 text-sm text-white disabled:opacity-50">{busy ? `Running ${RUNS} simulations` : "Run my design"}</button>
        {empty && <span className="text-sm text-neutral-600">Draw something first.</span>}
      </div>
      {error !== null && <p role="alert" className="mt-2 text-sm text-orange-800">{error instanceof Error ? error.message : "The run failed."}</p>}
      {state && <div className="mt-3"><RunResults mine={state.mine} refs={state.refs} testCaseLabel={scenario.testCases.find((t) => t.id === caseId)!.label} /></div>}
      {state && <p className="mt-2 text-xs text-neutral-600">Rankings between designs are reliable; absolute numbers are within roughly 20 to 50% (ADR 0004).</p>}
      {error !== null && !(error instanceof Error) && <ErrorNotice error={error} />}
    </section>
  );
}
