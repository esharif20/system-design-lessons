"use client";
// The problem's board: the lesson scenarios' whiteboard, component bar, inspector and run drawer,
// without their submit and review steps.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { graphHash, type DesignGraph, type Problem, type SimResult } from "@/src/contracts";
import type { Terms } from "@/src/explainer/parse";
import type { ProblemFeedback } from "@/src/problems/feedback";
import { variant } from "@/src/problems/variant";
import { analyse } from "@/src/sim";
import { bigMiss, loadPredictions } from "@/src/scenario/runs";
import { boardToGraph, inferredCacheAside, nodeLabels, patchParams, patchSdm, sdmOf, type BoardElement } from "@/src/scenario/board";
import { TYPE_LABEL } from "@/src/scenario/componentMeta";
import { EdgeInspector, NodeInspector } from "@/src/scenario/Inspector";
import { Palette } from "@/src/scenario/Palette";
import { load, save } from "@/src/scenario/persist";
import { RunDrawer } from "@/src/scenario/RunDrawer";
import { SplitView } from "@/src/scenario/SplitView";
import { useReducedMotion } from "@/src/scenario/useReducedMotion";
import type { ScenarioView } from "@/src/scenario/view";
import type { BoardHandle, Selection } from "@/src/scenario/Whiteboard";
import { WhiteboardLoader } from "@/src/scenario/WhiteboardLoader";
import { graphToElements } from "@/src/whiteboard/palette";
import { ApproachCard } from "./ApproachCard";
import { useAttempt, variantLine } from "./attempts";
import type { FeedbackRequest, FeedbackResponse } from "./feedback.worker";
import { saveResult } from "./progress";
import { Prose } from "./Prose";
import { plain, Reveal } from "./Reveal";
import { ExplainBack, StuckButton } from "./Tutor";

const EMPTY: DesignGraph = { version: 1, nodes: [], edges: [] };
// Each variant keeps its own board: its start design has different numbers.
const boardKey = (id: string, seed: number) => `problem:${id}${seed ? `:${seed}` : ""}`;

// The saved board, or the variant's start design. Excalidraw's converter touches window, so it is
// fetched here rather than imported.
async function initialElements(key: string, start: DesignGraph | undefined): Promise<unknown[]> {
  const saved = load(window.localStorage, key).elements;
  if (saved.length) return saved;
  if (!start) return [];
  const { convertToExcalidrawElements } = await import("@excalidraw/excalidraw");
  return convertToExcalidrawElements(graphToElements(start, { labels: true }) as never) as unknown[];
}

// The approaches are the answers: they open once the design passes, or when the learner asks. A
// failed run keeps them hidden (it used to reveal them all, even on the untouched start design).
export const showApproaches = (passed: boolean | undefined, asked: boolean): boolean => passed === true || asked;

export function ProblemBoard({ problem, terms }: { problem: Problem; terms: Terms }) {
  const reduced = useReducedMotion();
  const { seed, values, record } = useAttempt(problem);
  const v = useMemo(() => variant(problem, values), [problem, values]);
  const key = boardKey(problem.id, seed ?? 0);
  // Cost is only shown where the problem checks it; elsewhere every design reads "0.0p".
  const costed = useMemo(() => v.testCases.some((tc) => tc.invariants.some((i) => i.kind === "monthly_cost_below")), [v.testCases]);
  const [initial, setInitial] = useState<{ n: number; elements: unknown[] } | null>(null);
  const [graph, setGraph] = useState<DesignGraph>(EMPTY);
  const [elements, setElements] = useState<readonly BoardElement[]>([]);
  const [boardWarnings, setBoardWarnings] = useState<string[]>([]);
  const [selection, setSelection] = useState<Selection>(null);
  const [bottleneck, setBottleneck] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ value: ProblemFeedback; unchanged: boolean } | null>(null);
  const [why, setWhy] = useState<Record<string, string>>({});
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [runs, setRuns] = useState(0); // keys explain-back afresh for each run
  const [ranGraph, setRanGraph] = useState<DesignGraph | null>(null); // the design the feedback is for
  // The last run's GH-58 guess, when it was more than 3 times off on the main test case: the one the
  // tutor's server checks a missed prediction against.
  const [missed, setMissed] = useState<{ op?: string; p99Ms: number } | null>(null);
  // The approach set beside the board, with the board as it was when asked.
  const [compared, setCompared] = useState<{ id: string; graph: DesignGraph; elements: unknown[]; runs?: { mine: SimResult; theirs: SimResult }; error?: string } | null>(null);
  const compareWorker = useRef<Worker | null>(null);
  const handle = useRef<BoardHandle | null>(null);
  const worker = useRef<Worker | null>(null);
  const request = useRef(0);
  const fitted = useRef(false);

  useEffect(() => {
    if (seed === null) return; // the URL is read after hydration
    let live = true;
    initialElements(key, v.start).then((els) => live && setInitial({ n: 0, elements: els }));
    return () => {
      live = false;
    };
  }, [seed, key, v.start]);

  useEffect(() => () => { worker.current?.terminate(); compareWorker.current?.terminate(); }, []);

  // With no graph: only the numbers the wrong designs' text quotes.
  function check(ran?: DesignGraph) {
    worker.current ??= new Worker(new URL("./feedback.worker.ts", import.meta.url), { type: "module" });
    const id = ++request.current;
    setChecking(ran !== undefined);
    setError(null);
    worker.current.onmessage = (e: MessageEvent<FeedbackResponse>) => {
      if (e.data.id !== request.current) return;
      setChecking(false);
      if ("error" in e.data) return setError(e.data.error);
      setWhy(e.data.why);
      const f = e.data.feedback;
      if (!f || !ran) return;
      const unchanged = !!v.start && graphHash(v.start) === graphHash(ran);
      setFeedback({ value: f, unchanged });
      saveResult(problem.id, f.match.kind === "approach" ? f.match.id : null, f.passed);
      // Running the untouched start design is how you find the fault, not an attempt at fixing it.
      if (!unchanged) record(f.passed);
      // The run drawer keeps the guess under this view's id; a big miss on this design asks why.
      setRanGraph(ran);
      const latest = loadPredictions(window.localStorage, `problem:${problem.id}`).filter((p) => !p.probeId && p.graphHash === graphHash(ran)).at(-1);
      const off = latest?.guess && latest.actual && latest.testCaseId === v.testCases[0].id && bigMiss(latest) && Math.max(latest.actual.p99Ms / latest.guess.p99Ms, latest.guess.p99Ms / latest.actual.p99Ms) > 3;
      setMissed(off ? { op: latest.op, p99Ms: latest.guess!.p99Ms } : null);
    };
    worker.current.onerror = () => {
      setChecking(false);
      setError("Feedback failed to run. Reload the page and try again.");
      worker.current?.terminate();
      worker.current = null;
    };
    worker.current.postMessage({ id, problem, graph: ran, values } satisfies FeedbackRequest);
  }

  // Its own worker, so a comparison and a run's feedback cannot take each other's replies.
  function openCompare(approachId: string) {
    const approach = problem.approaches.find((a) => a.id === approachId)!;
    const snapshot = { id: approachId, graph, elements: elements.filter((e) => !e.isDeleted) as unknown[] };
    compareWorker.current?.terminate();
    const w = (compareWorker.current = new Worker(new URL("./feedback.worker.ts", import.meta.url), { type: "module" }));
    const failed = () => setCompared({ ...snapshot, error: "The two designs could not be run. Close this and try again." });
    w.onmessage = (e: MessageEvent<FeedbackResponse>) => {
      if ("error" in e.data || !e.data.compared) return failed();
      setCompared({ ...snapshot, runs: e.data.compared });
    };
    w.onerror = failed;
    setCompared(snapshot);
    w.postMessage({ id: 0, problem, graph, against: approach.graph, values } satisfies FeedbackRequest);
  }
  const closeCompare = () => { compareWorker.current?.terminate(); setCompared(null); };
  const shown = compared && problem.approaches.find((a) => a.id === compared.id);
  // Nothing to set beside an approach until the board has a part on it.
  const onCompare = graph.nodes.length ? openCompare : undefined;

  const onGraph = useCallback(
    (g: DesignGraph, warnings: string[], els: readonly BoardElement[]) => {
      setBoardWarnings((prev) => (prev.join("\n") === warnings.join("\n") ? prev : warnings));
      setGraph((prev) => (JSON.stringify(prev) === JSON.stringify(g) ? prev : g));
      setElements((prev) => (prev.length === els.length && prev.every((e, i) => e === els[i]) ? prev : els));
      save(window.localStorage, key, { elements: els.filter((e) => !e.isDeleted) });
      // A fresh board opens centred and whole, clear of the toolbar.
      if (!fitted.current && handle.current && els.length) {
        fitted.current = true;
        requestAnimationFrame(() => handle.current?.overview());
      }
    },
    [key],
  );
  const onHandle = useCallback((h: BoardHandle) => { handle.current = h; }, []);

  const reset = async () => {
    save(window.localStorage, key, { elements: [] });
    const els = await initialElements(key, v.start);
    setInitial((i) => ({ n: (i?.n ?? 0) + 1, elements: els }));
    setGraph(boardToGraph(els as BoardElement[]).graph);
    setSelection(null);
    setBottleneck(null);
    setFeedback(null);
    fitted.current = false;
  };

  const util = useMemo(() => {
    const out: Record<string, { u: number; bottleneck: boolean }> = {};
    if (!graph.nodes.length) return out;
    try {
      for (const n of analyse(graph, v.testCases[0]).nodes) out[n.id] = { u: n.utilisation, bottleneck: n.id === bottleneck };
    } catch {
      // An unfinished design has no figures yet.
    }
    return out;
  }, [graph, v.testCases, bottleneck]);

  // The run drawer reads only the test cases and the reference graphs, which it draws as unlabelled ticks.
  const scenario = useMemo(
    () => ({ id: `problem:${problem.id}`, testCases: v.testCases, references: problem.approaches.map((a) => ({ id: a.id, rank: a.rank, graph: a.graph })), grading: "sim", probes: [] }) as unknown as ScenarioView,
    [problem, v.testCases],
  );

  const label = useMemo(() => nodeLabels(elements, (id) => { const n = graph.nodes.find((x) => x.id === id); return n ? TYPE_LABEL[n.type] : id; }), [elements, graph]);
  const edit = (sdmId: string, fn: (e: BoardElement) => BoardElement) => {
    const el = elements.find((e) => !e.isDeleted && sdmOf(e).id === sdmId);
    if (el) handle.current?.patch(el.id, fn);
  };
  const node = selection?.kind === "node" ? graph.nodes.find((n) => n.id === selection.sdmId) : undefined;
  const edge = selection?.kind === "edge" ? graph.edges.find((e) => e.id === selection.sdmId) : undefined;

  const line = variantLine(problem, values);

  return (
    <div className="grid gap-6">
      {line && <p className="t-ui rounded-[10px] border border-accent bg-paper p-3">{line}</p>}
      <section aria-label="Board" className="overflow-hidden rounded-[10px] border border-grid-major bg-paper">
        <div className="flex flex-col md:flex-row">
          <div className="hidden shrink-0 md:flex">
            <Palette rail palette={problem.palette} onAdd={(t) => handle.current?.add(t)} />
          </div>
          <div className="relative h-[28rem] min-w-0 md:h-[34rem] md:flex-1">
            {initial && <WhiteboardLoader key={initial.n} initial={initial.elements} utilisation={util} bottleneckGlow={bottleneck !== null} onGraph={onGraph} onSelect={setSelection} onDrill={() => {}} onHandle={onHandle} reducedMotion={reduced} />}
          </div>
          <aside aria-label="Details" className="shrink-0 border-t border-grid-major p-4 md:w-72 md:overflow-y-auto md:border-s md:border-t-0">
            {node ? (
              <NodeInspector node={node} util={util[node.id]?.u} onProfile={(p) => edit(node.id, (e) => patchSdm(e, { profile: p }))} onParam={(k, v) => edit(node.id, (e) => patchParams(e, k, v))} onDrill={() => {}} />
            ) : edge && selection ? (
              <EdgeInspector edge={edge} fromLabel={label(edge.from)} toLabel={label(edge.to)} inferred={inferredCacheAside(elements, graph).get(edge.id)} onPatch={(p) => handle.current?.patch(selection.elementId, (e) => patchSdm(e, p))} />
            ) : (
              <p className="t-ui text-muted">Add components, connect them with arrows, and select one to tune it.</p>
            )}
            <button type="button" onClick={reset} className="mt-4 min-h-11 w-full rounded-lg border border-grid-major px-3 text-sm font-medium text-ink hover:border-ink">Start again</button>
          </aside>
        </div>
        <details className="border-t border-grid-major md:hidden">
          <summary className="min-h-11 cursor-pointer px-4 py-3 text-base font-semibold text-accent">Add a component</summary>
          <Palette sheet palette={problem.palette} onAdd={(t) => handle.current?.add(t)} />
        </details>
        <RunDrawer scenario={scenario} graph={graph} labelOf={label} boardWarnings={boardWarnings} showCost={costed} onRan={() => handle.current?.reveal()} onBottleneck={(id) => { setBottleneck(id); if (id) { setRuns((n) => n + 1); check(graph); } }} />
      </section>

      <div aria-live="polite">
        {checking && <p className="t-ui text-muted">Working out your approach</p>}
        {error && <p role="alert" className="t-ui text-bad">{error}</p>}
        {feedback && !checking && problem.approaches.length > 0 && <ApproachCard feedback={feedback.value} unchanged={feedback.unchanged} terms={terms} onCompare={onCompare} />}
      </div>

      {feedback && !checking && ranGraph && !feedback.unchanged && feedback.value.passed ? (
        <ExplainBack key={`solved-${runs}`} problemId={problem.id} trigger="solved" design={{ graph: ranGraph }} values={values} terms={terms} />
      ) : feedback && !checking && ranGraph && missed ? (
        <ExplainBack key={`missed-${runs}`} problemId={problem.id} trigger="prediction_missed" design={{ graph: ranGraph }} values={values} prediction={missed} terms={terms} />
      ) : null}
      {!feedback?.value.passed && <StuckButton problemId={problem.id} design={() => (graph.nodes.length ? { graph } : null)} values={values} terms={terms} />}

      {/* A problem with no approaches has nothing to reveal; the rest stay hidden until solved or asked for. */}
      {problem.approaches.length === 0 ? null : showApproaches(feedback?.value.passed, revealed) ? (
        <Reveal problem={problem} yours={feedback?.value.match.kind === "other" ? undefined : feedback?.value.match.id} why={why} terms={terms} onCompare={onCompare} />
      ) : (
        <button type="button" onClick={() => { setRevealed(true); check(); }} className="min-h-11 justify-self-start rounded-lg border border-grid-major bg-paper px-4 text-sm font-medium text-ink hover:border-ink">Show the approaches</button>
      )}

      {compared && shown && (
        <SplitView
          full
          mineElements={compared.elements}
          mineGraph={compared.graph}
          mineResult={compared.runs?.mine ?? null}
          reference={{ id: shown.id, title: shown.title, graph: shown.graph! }}
          refResult={compared.runs?.theirs ?? null}
          testCaseLabel={v.testCases[0].label}
          status={compared.error ?? "Running both designs"}
          showCost={costed}
          why={<div className="mt-3"><Prose md={plain(shown.tradeoffsMd)} terms={terms} /></div>}
          onClose={closeCompare}
        />
      )}
    </div>
  );
}
