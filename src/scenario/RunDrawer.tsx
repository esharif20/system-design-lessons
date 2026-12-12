"use client";
import { Listbox } from "@/src/ui/Listbox";
import { primary } from "@/src/ui/Button";
import { useEffect, useRef, useState } from "react";
import { graphHash, type DesignGraph, type Series, type SimResult, type TestCase } from "@/src/contracts";
import { BreakIt } from "./BreakIt";
import { ErrorNotice } from "./Notice";
import { GuessRow, PredictPanel, type Guess } from "./PredictPanel";
import { actualOf, askedFor, loadPredictions, predictionOp, savePrediction, type LocalPrediction } from "./runs";
import { checkRunnable, friendlyWarnings } from "./runCheck";
import { DesignRunButton } from "@/src/practice/lab/DesignRun";
import { RealCache } from "./RealCache";
import { RunResults, Verdict } from "./RunResults";
import { Timeline } from "./runs/Timeline";
import { judgedRun } from "./judgedRun";
import { createSimClient, type SimClient } from "./simClient";
import { Workings } from "@/src/workings/Workings";
import type { ScenarioView, ViewProbe } from "./view";

// 20 shortened runs keep a full comparison to a few seconds; the engine scales the window to the request budget.
const RUNS = 20;
const OPTS = { runs: RUNS, maxRequests: 4000 };
// A scheduled case also gets one longer run for the timeline (GH-96): enough requests that each
// window's p99 means something, still a fraction of the browser budget.
const TIMELINE_OPTS = { maxRequests: 50_000 };

// Whether the results are folded away, kept in the browser like the board's side panels (panels.ts).
export const DRAWER_KEY = "sdm:run-results-collapsed";
function loadOpen(): boolean {
  try {
    return window.localStorage.getItem(DRAWER_KEY) !== "true";
  } catch {
    return true;
  }
}
// Predictions live beside the board in localStorage; a blocked store gets a throwaway one.
function predictionStore(): Pick<Storage, "getItem" | "setItem"> {
  try {
    return window.localStorage;
  } catch {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
  }
}
const hashOf = (g: DesignGraph) => {
  try {
    return graphHash(g);
  } catch {
    return "";
  }
};

function saveOpen(open: boolean) {
  try {
    window.localStorage.setItem(DRAWER_KEY, String(!open));
  } catch {
    // A full or blocked store only loses the preference.
  }
}

export function RunDrawer({ scenario, graph, onBottleneck, labelOf = (id) => id, boardWarnings, showCost = true, onRan }: { scenario: ScenarioView; graph: DesignGraph; onBottleneck: (nodeId: string | null) => void; labelOf?: (nodeId: string) => string; boardWarnings?: string[]; showCost?: boolean; onRan?: () => void }) {
  const [caseId, setCaseId] = useState(scenario.testCases[0].id);
  const [state, setState] = useState<{ mine: SimResult; refs: SimResult[]; graph: DesignGraph; series?: Series; previous?: Series } | null>(null);
  // The last timeline of each case, so the next run of that case draws it as a ghost.
  const lastSeries = useRef<Record<string, Series>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [open, setOpen] = useState(loadOpen);
  const sim = useRef<SimClient | null>(null);
  // Predict, then run (GH-58): the open question, the plain run's guess and each probe's.
  const [asking, setAsking] = useState<{ probe?: ViewProbe; resolve: (g: Guess | null) => void } | null>(null);
  const [guess, setGuess] = useState<LocalPrediction | null>(null);
  const [probeGuesses, setProbeGuesses] = useState<Record<string, LocalPrediction>>({});
  const probeAsked = useRef<Record<string, Guess | null>>({});
  const ask = (probe?: ViewProbe) => new Promise<Guess | null>((resolve) => setAsking({ probe, resolve: (g) => { setAsking(null); resolve(g); } }));
  const remember = (p: LocalPrediction) => savePrediction(predictionStore(), scenario.id, p);
  const record = (hash: string, tc: TestCase, g: Guess | null, after: SimResult, probeId?: string, down: string[] = []): LocalPrediction => {
    const op = predictionOp(tc);
    const p: LocalPrediction = { graphHash: hash, testCaseId: tc.id, ...(probeId ? { probeId } : {}), at: new Date().toISOString(), skipped: g === null, op, ...(g ? { guess: g, actual: actualOf(after, op, down) } : {}) };
    remember(p);
    return p;
  };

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
    // Asked before the first run of each design, and again once the board changes.
    const hash = hashOf(graph);
    const g = hash && !askedFor(loadPredictions(predictionStore(), scenario.id), hash) ? await ask() : undefined;
    setGuess(null);
    setProbeGuesses({});
    setBusy(true);
    setError(null);
    try {
      const opts = OPTS;
      const mine = await judgedRun(sim.current!, graph, tc, opts);
      const refs: SimResult[] = [];
      for (const r of scenario.references) refs.push(await sim.current!.run<SimResult>({ kind: "monte_carlo", graph: r.graph, testCase: tc, opts }));
      const series = tc.schedule?.length ? (await sim.current!.run<SimResult>({ kind: "simulate", graph, testCase: tc, opts: TIMELINE_OPTS })).series : undefined;
      const previous = series ? lastSeries.current[tc.id] : undefined;
      if (series) lastSeries.current[tc.id] = series;
      if (g !== undefined) setGuess(record(hash, tc, g, mine));
      setState({ mine, refs, graph, series, previous }); // the graph that ran: probes compare against it, not later edits
      onBottleneck(mine.nodes.find((n) => n.bottleneck)?.id ?? null);
      onRan?.(); // the board brings the design back into view if it was scrolled away
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const tcNow = scenario.testCases.find((t) => t.id === caseId)!;
  // A probe reruns this design with the same client and budget as the plain run, and is judged the same way.
  const runProbe = (g: DesignGraph, tc: TestCase) => judgedRun(sim.current!, g, tc, OPTS);
  // The parts of the board a guess can name; the client only sends.
  const guessNodes = (state?.graph ?? graph).nodes.filter((n) => n.type !== "client").map((n) => ({ id: n.id, label: labelOf(n.id) }));
  const panel = (probe?: ViewProbe) => asking && asking.probe?.id === probe?.id && (
    <PredictPanel key={probe?.id ?? "run"} nodes={guessNodes} op={predictionOp(tcNow)} title={probe ? `Before "${probe.label}": two quick guesses` : undefined} onDone={asking.resolve} />
  );
  const row = (p: LocalPrediction | undefined | null) => p && <GuessRow p={p} labelOf={labelOf} onWhy={(why) => remember({ ...p, why })} />;
  const warnings = state ? friendlyWarnings(state.mine.warnings, graph, labelOf) : [];
  return (
    <section aria-label="Run results" className="max-h-[50%] shrink-0 [contain:inline-size] sm:max-h-[max(14rem,calc(100%-32rem))] overflow-y-auto border-t-2 border-ink bg-paper p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <Listbox label="Test case" className="w-full sm:w-0 sm:min-w-40 sm:flex-1" value={caseId} onChange={(v) => { setCaseId(v); setState(null); setRefusal(null); onBottleneck(null); }} options={scenario.testCases.map((t) => ({ value: t.id, label: t.label }))} />
        <div className="flex gap-3 sm:contents">
          <button type="button" onClick={run} disabled={busy || asking !== null} className={primary("md", "flex-1 sm:flex-none")}>{busy ? "Running" : "Run my design"}</button>
          <DesignRunButton graph={graph} testCases={[tcNow]} traffic={scenario.lab?.cache} probes={scenario.probes} labelOf={labelOf} disabled={busy || asking !== null} leftOut={(boardWarnings ?? []).map((w) => ({ label: w.replace(/\.$/, ""), why: "" }))} />
          <button type="button" aria-expanded={open} aria-controls="run-results-body" onClick={() => show(!open)} className="min-h-11 shrink-0 rounded-lg border border-grid-major bg-paper px-3 text-sm font-medium text-ink transition-colors duration-150 hover:border-ink sm:min-h-10 sm:pointer-coarse:min-h-11">{open ? "Hide results" : "Show results"}</button>
        </div>
      </div>
      {!open && state && <Verdict mine={state.mine} />}
      <div id="run-results-body" hidden={!open}>
        {!asking?.probe && panel()}
        {refusal && <p role="status" className="mt-2 border-l-4 border-orange-700 bg-orange-50 px-3 py-2 text-sm text-orange-900">{refusal}</p>}
        {error !== null && <p role="alert" className="mt-2 text-sm text-orange-800">{error instanceof Error ? error.message : "The run failed."}</p>}
        {state && <div className="mt-3">{row(guess)}<RunResults mine={state.mine} refs={state.refs} testCaseLabel={tcNow.label} checks={tcNow.invariants} boardWarnings={boardWarnings} labelOf={labelOf} showCost={showCost} unpriced={state.graph.nodes.filter((n) => n.type !== "client" && n.profile === "generic").map((n) => labelOf(n.id))} /><RealCache lab={scenario.lab} graph={state.graph} mine={state.mine} testCase={tcNow} rerun={runProbe} />
          {state.series && <div className="mt-4"><Timeline series={state.series} previous={state.previous} checks={tcNow.invariants} start={tcNow.startsAt} marks={(tcNow.schedule ?? []).flatMap((s) => (s.label ? [{ atS: s.atS, label: s.label }] : []))} /></div>}</div>}
        {warnings.length === 1 && <p className="mt-2 text-xs text-neutral-600">{warnings[0]}</p>}
        {warnings.length > 1 && (
          <details className="mt-2 text-xs text-neutral-600">
            <summary className="cursor-pointer py-1">{warnings[0]} (and {warnings.length - 1} more)</summary>
            <ul className="list-disc pl-5">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          </details>
        )}
        {state && scenario.grading === "sim" && <BreakIt key={`${state.mine.graphHash}:${state.mine.testCaseId}`} probes={scenario.probes ?? []} graph={state.graph} testCase={tcNow} before={state.mine} run={runProbe} labelOf={labelOf}
          locked={asking !== null}
          prompt={asking?.probe ? panel(asking.probe) : null}
          beforeRun={async (probe) => { probeAsked.current[probe.id] = await ask(probe); return true; }}
          onResult={({ probe, report }, after) => {
            const g = probeAsked.current[probe.id];
            if (g === undefined) return;
            const p = record(hashOf(state.graph), tcNow, g, after, probe.id, report.down);
            setProbeGuesses((m) => ({ ...m, [probe.id]: p }));
          }}
        >{(r) => row(probeGuesses[r.probe.id])}</BreakIt>}
        {state && <Workings graph={state.graph} testCase={tcNow} result={state.mine} labelOf={labelOf} maxRequests={OPTS.maxRequests} />}
        {state && <p className="mt-2 text-xs text-neutral-600">The checks come from one run at typical prices and speeds, the same run your grade uses. The bill and the spread come from {RUNS} runs that vary both, so they can read higher.</p>}
        {state && <p className="mt-2 text-xs text-neutral-600">Rankings between designs are reliable; absolute numbers are within roughly 20 to 50%.</p>}
        {error !== null && !(error instanceof Error) && <ErrorNotice error={error} />}
      </div>
    </section>
  );
}
