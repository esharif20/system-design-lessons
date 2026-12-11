"use client";
// GH-90: swap the cache's assumed hit rate for the one the real algorithm measures at the learner's
// size, then show the two runs side by side. Nothing runs until the learner asks.
import { useEffect, useRef, useState } from "react";
import type { DesignGraph, GraphNode, ScenarioPublic, SimResult, TestCase } from "@/src/contracts";
import { labInput, modelHitRate, pct, roundRate } from "@/src/labs/measured";
import { useCacheRun } from "@/src/practice/lab/useCacheRun";
import { Verdict } from "./RunResults";
import { median, ms, ratePct, worstP99 } from "./runs";
import { useReducedMotion } from "./useReducedMotion";

export type ScenarioLab = ScenarioPublic["lab"];

const worstError = (r: SimResult) => Math.max(0, ...Object.values(r.ops).map((o) => o.errorRate));

function Column({ title, tag, result }: { title: string; tag?: string; result: SimResult }) {
  const p99 = worstP99(result.samples);
  return (
    <div aria-label={title} role="group" className="min-w-0 border border-grid-major p-3">
      <p className="text-sm font-semibold">{title}{tag && <span className="ml-2 rounded bg-neutral-100 px-1.5 py-0.5 text-xs font-medium text-neutral-700">{tag}</span>}</p>
      <Verdict mine={result} />
      <dl className="mt-2 grid grid-cols-2 gap-x-3 text-sm">
        <dt className="text-neutral-600">p99</dt>
        <dd className="font-mono tabular-nums">{p99 ? ms(median(p99.values)) : "n/a"}</dd>
        <dt className="text-neutral-600">Error rate</dt>
        <dd className="font-mono tabular-nums">{ratePct(worstError(result))}</dd>
      </dl>
    </div>
  );
}

export function RealCache({ lab, graph, mine, testCase, rerun }: { lab?: ScenarioLab; graph: DesignGraph; mine: SimResult; testCase: TestCase; rerun: (g: DesignGraph, tc: TestCase) => Promise<SimResult> }) {
  const caches = graph.nodes.filter((n) => n.type === "cache");
  const node: GraphNode | undefined = caches[0];
  const traffic = lab?.cache;
  const [on, setOn] = useState(false);
  const [measured, setMeasured] = useState<{ rate: number; result: SimResult } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const { state, run, start } = useCacheRun();
  const reduced = useReducedMotion();
  const handled = useRef<unknown>(null);

  // A new run of the design drops the old comparison.
  useEffect(() => { setOn(false); setMeasured(null); setFailed(null); handled.current = null; }, [mine]);

  useEffect(() => {
    if (!on || !node || !traffic || state.status !== "done" || !run || handled.current === run) return;
    handled.current = run;
    const rate = roundRate(run.trace.result.hitRate);
    const patched: DesignGraph = { ...graph, nodes: graph.nodes.map((n) => (n.id === node.id ? { ...n, params: { ...(n.params ?? {}), hitRate: rate } } : n)) };
    rerun(patched, testCase).then((result) => setMeasured({ rate, result }), (e) => setFailed(e instanceof Error ? e.message : "The run failed."));
  }, [on, node, traffic, state.status, run, graph, testCase, rerun]);

  if (!node || !traffic) return null;
  const model = modelHitRate(node);
  const toggle = (next: boolean) => {
    setOn(next);
    setMeasured(null);
    setFailed(null);
    handled.current = null;
    if (next) start([labInput(traffic, node, 1)]);
  };
  const working = on && !measured && !failed && state.status !== "error" && state.status !== "dead";
  const problem = failed ?? (state.status === "error" || state.status === "dead" ? state.message : null);

  return (
    <div className="mt-3 border-t border-grid-major pt-3">
      <label className="flex min-h-11 items-start gap-2 text-sm">
        <input type="checkbox" role="switch" className="mt-1 size-4" checked={on} onChange={(e) => toggle(e.target.checked)} />
        <span><span className="font-medium">Real cache</span>: Model assumes {pct(model)}. Run the real algorithm with your cache size.</span>
      </label>
      {caches.length > 1 && <p className="text-xs text-neutral-600">Your design has {caches.length} caches; this uses the first.</p>}
      {working && <p role="status" className={`text-xs text-neutral-600 ${reduced ? "" : "animate-pulse"}`}>Running the cache on your traffic</p>}
      {problem && <p role="alert" className="text-sm text-orange-800">{problem}</p>}
      {measured && (
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Column title={`Modelled (${pct(model)})`} result={mine} />
          <Column title={`Measured (${pct(measured.rate)})`} tag="measured" result={measured.result} />
        </div>
      )}
    </div>
  );
}
