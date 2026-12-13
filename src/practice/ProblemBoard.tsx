"use client";
// The problem's board in the practice workspace (GH-83): the lessons' whiteboard and palette, a run
// bar of requirement chips, the results drawer and the approaches, in one screen.
import { downNodes } from "@/src/sim/probe";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { graphHash, type DesignGraph, type Problem, type SimResult } from "@/src/contracts";
import type { Terms } from "@/src/explainer/parse";
import { RUN_REQUESTS, type ProblemFeedback } from "@/src/problems/feedback";
import { variant } from "@/src/problems/variant";
import { analyse } from "@/src/sim";
import { actualOf, askedFor, bigMiss, loadPredictions, predictionOp, savePrediction, type LocalPrediction } from "@/src/scenario/runs";
import { boardToGraph, inferredCacheAside, nodeLabels, patchParams, patchSdm, sdmOf, type BoardElement } from "@/src/scenario/board";
import { TYPE_LABEL } from "@/src/scenario/componentMeta";
import { EdgeInspector } from "@/src/scenario/Inspector";
import { Palette } from "@/src/scenario/Palette";
import { load, save } from "@/src/scenario/persist";
import type { Guess } from "@/src/scenario/PredictPanel";
import { checkRunnable } from "@/src/scenario/runCheck";
import { SplitView } from "@/src/scenario/SplitView";
import { useReducedMotion } from "@/src/scenario/useReducedMotion";
import type { BoardHandle, Selection } from "@/src/scenario/Whiteboard";
import { WhiteboardLoader } from "@/src/scenario/WhiteboardLoader";
import { graphToElements } from "@/src/whiteboard/palette";
import { ApproachCard } from "./ApproachCard";
import { CacheLabButton, trafficOf } from "./lab/BoardLab";
import { DesignRunButton } from "./lab/DesignRun";
import { LeftOutNote } from "./lab/DesignRunLeftOut";
import { leftOut } from "@/src/labs/design/leftOut";
import { useBoardReadBack } from "@/src/scenario/WhiteboardReadBack";
import { useAttempt, variantLine } from "./attempts";
import type { FeedbackRequest, FeedbackResponse } from "./feedback.worker";
import { saveResult } from "./progress";
import { Prose } from "./Prose";
import { plain, Reveal } from "./Reveal";
import { showApproaches } from "./showApproaches";
import { ExplainBack, StuckButton } from "./Tutor";
import { GuessPanel } from "./workspace/GuessPanel";
import { hitsOf, withWork, type WorkContext } from "@/src/scenario/work";
import { NodePanel } from "./workspace/NodePanel";
import { Race, type RunRace } from "./workspace/Race";
import { racePoint } from "./workspace/racePoints";
import { chipStates, requirementChips } from "./workspace/requirements";
import { interviewerAsks, nextAction, ResultsDrawer } from "./workspace/ResultsDrawer";
import { PhoneRunBar, RunBar } from "./workspace/RunBar";
import { RunsList } from "./workspace/RunsList";
import { addRun, sessionStore, useSessionRuns } from "./workspace/sessionRuns";
import { LockedApproaches, useDesktop, useWorkspace, Workspace, type Frame } from "./workspace/Workspace";
import { INSPECTOR_PX } from "./workspace/parts";
import { LeanBoard, PhoneAdd, frameFor, NextProblem } from "./workspace/parts";
import { Workings } from "@/src/workings/Workings";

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

type Shown = { value: ProblemFeedback; unchanged: boolean; graph: DesignGraph; guess: LocalPrediction | null };

export function ProblemBoard({ problem, terms, frame, race }: { problem: Problem; terms: Terms; frame?: Frame; race?: RunRace }) {
  const reduced = useReducedMotion();
  const desktop = useDesktop();
  const ws = useWorkspace();
  const { seed, values, record } = useAttempt(problem);
  const v = useMemo(() => variant(problem, values), [problem, values]);
  // GH-119: the work sets the hit rates and the named profiles' service times on every board.
  const work = useMemo<WorkContext>(() => ({ work: problem.work, cases: v.testCases, start: v.start, traffic: trafficOf(problem) }), [problem, v]);
  const key = boardKey(problem.id, seed ?? 0);
  const scenarioId = `problem:${problem.id}`;
  // Cost is only shown where the problem checks it; elsewhere every design reads "0.0p".
  const costed = useMemo(() => v.testCases.some((tc) => tc.invariants.some((i) => i.kind === "monthly_cost_below")), [v.testCases]);
  const [initial, setInitial] = useState<{ n: number; elements: unknown[] } | null>(null);
  const [graph, setGraph] = useState<DesignGraph>(EMPTY);
  const [elements, setElements] = useState<readonly BoardElement[]>([]);
  const [boardWarnings, setBoardWarnings] = useState<string[]>([]);
  const [selection, setSelection] = useState<Selection>(null);
  const [dismissed, setDismissed] = useState<string | null>(null); // the selection whose inspector was closed
  const [feedback, setFeedback] = useState<Shown | null>(null);
  const [why, setWhy] = useState<Record<string, string>>({});
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [runCount, setRunCount] = useState(0); // keys explain-back afresh for each run
  const [asking, setAsking] = useState<((g: Guess | null) => void) | null>(null);
  const [rung, setRung] = useState(0); // the highest hint rung reached this attempt
  const log = useSessionRuns(problem.id);
  const [adding, setAdding] = useState(false);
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

  const stray = useMemo(() => leftOut(elements), [elements]);
  const showElement = useCallback((id: string) => handle.current?.focus(id), []);
  const label = useMemo(() => nodeLabels(elements, (id) => { const n = graph.nodes.find((x) => x.id === id); return n ? TYPE_LABEL[n.type] : id; }), [elements, graph]);
  const readBack = useBoardReadBack({ elements, graph, ops: v.testCases[0]?.load.operations ?? [], board: key, labelOf: label, patch: (id, fn) => handle.current?.patch(id, fn) });

  // With no graph: only the numbers the wrong designs' text quotes.
  function check(ran?: DesignGraph, guess?: Guess | null) {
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
      saveResult(problem.id, f.match.kind === "approach" ? f.match.id : null, f.passed);
      // Running the untouched start design is how you find the fault, not an attempt at fixing it.
      if (!unchanged) record(f.passed, rung);
      const tc = v.testCases[0];
      const op = predictionOp(tc);
      let p: LocalPrediction | null = null;
      if (guess !== undefined) {
        p = { graphHash: hashOf(ran), testCaseId: tc.id, at: new Date().toISOString(), skipped: guess === null, op, ...(guess ? { guess, actual: actualOf(f.results[0], op) } : {}) };
        savePrediction(predictionStore(), scenarioId, p);
      }
      setFeedback({ value: f, unchanged, graph: ran, guess: p });
      setRunCount((n) => n + 1);
      const states = chipStates(requirementChips(v.testCases, costed), v.testCases, f.results);
      const top = f.results[0]?.nodes.find((n) => n.bottleneck);
      const p99s = Object.values(f.results[0]?.ops ?? {}).map((o) => o.p99Ms);
      addRun(sessionStore(), problem.id, { passed: f.passed, met: states.filter((s) => s.status === "pass").length, total: states.length, ...(p99s.length ? { p99Ms: Math.max(...p99s) } : {}), ...(top ? { bottleneck: label(top.id) } : {}), ...(f.title ? { title: f.title } : {}) });
      handle.current?.reveal();
      // A pass opens the approaches, with the race of yours against each.
      if (f.passed && !unchanged) {
        ws.setTab("approaches");
        ws.setOpen(true);
      }
    };
    worker.current.onerror = () => {
      setChecking(false);
      setError("Feedback failed to run. Reload the page and try again.");
      worker.current?.terminate();
      worker.current = null;
    };
    worker.current.postMessage({ id, problem, graph: ran, values } satisfies FeedbackRequest);
  }

  async function run() {
    readBack.logRun();
    const verdict = checkRunnable(graph, label);
    if (!verdict.ok) return setRefusal(verdict.message);
    setRefusal(null);
    ws.setPhone("result");
    // Asked before the first run of each design, and again once the board changes.
    const hash = hashOf(graph);
    const g = hash && !askedFor(loadPredictions(predictionStore(), scenarioId), hash) ? await new Promise<Guess | null>((resolve) => setAsking(() => (x: Guess | null) => { setAsking(null); resolve(x); })) : undefined;
    check(graph, g);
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
    (drawn: DesignGraph, warnings: string[], els: readonly BoardElement[]) => {
      const g = withWork(drawn, work);
      setBoardWarnings((prev) => (prev.join("\n") === warnings.join("\n") ? prev : warnings));
      setGraph((prev) => (JSON.stringify(prev) === JSON.stringify(g) ? prev : g));
      setElements((prev) => (prev.length === els.length && prev.every((e, i) => e === els[i]) ? prev : els));
      save(window.localStorage, key, { elements: els.filter((e) => !e.isDeleted) });
      // A fresh board opens centred and whole, clear of the toolbar.
      if (!fitted.current && handle.current && els.length) {
        fitted.current = true;
        requestAnimationFrame(() => handle.current?.overview(phoneZoom()));
      }
    },
    [key, work],
  );
  const onHandle = useCallback((h: BoardHandle) => { handle.current = h; }, []);
  // The drawer takes height from the board; once the board has its new size, fit the design to it so
  // no part sits behind the drawer or the zoom controls.
  const drawerState = asking ? "ask" : checking ? "run" : feedback ? `done-${ws.open}` : "none";
  useEffect(() => {
    if (!fitted.current) return;
    const t = window.setTimeout(() => handle.current?.overview(phoneZoom()), 80);
    return () => window.clearTimeout(t);
  }, [drawerState]);
  // The floating inspector sits over the board's right edge; a part selected under it slides clear.
  const onSelect = useCallback((s: Selection) => {
    setSelection(s);
    setDismissed(null);
    if (s && desktop) requestAnimationFrame(() => handle.current?.keepClear?.(s.elementId, INSPECTOR_PX));
  }, [desktop]);

  const reset = async () => {
    save(window.localStorage, key, { elements: [] });
    const els = await initialElements(key, v.start);
    setInitial((i) => ({ n: (i?.n ?? 0) + 1, elements: els }));
    setGraph(withWork(boardToGraph(els as BoardElement[]).graph, work));
    setSelection(null);
    setFeedback(null);
    fitted.current = false;
  };

  const ran = feedback?.graph;
  const hasRun = runCount > 0;
  const bottleneck = ran && hashOf(ran) === hashOf(graph) ? feedback.value.results[0]?.nodes.find((n) => n.bottleneck)?.id ?? null : null;
  // No figures on the board before the first run, or they would answer the guess asked before it; and
  // the run's own figures while the board is as it ran, so the badge and the drawer quote one number.
  const runNodes = ran && !stale0(ran, graph) ? feedback.value.results[0]?.nodes : undefined;
  const util = useMemo(() => {
    const out: Record<string, { u: number; bottleneck: boolean }> = {};
    if (!graph.nodes.length || !hasRun || asking) return out;
    try {
      for (const n of runNodes ?? analyse(graph, v.testCases[0]).nodes) {
        // Phones show a badge only on the selected part and the bottleneck, or the board is all badges.
        if (!desktop && n.id !== bottleneck && n.id !== selection?.sdmId) continue;
        out[n.id] = { u: n.utilisation, bottleneck: n.id === bottleneck };
      }
    } catch {
      // An unfinished design has no figures yet.
    }
    return out;
  }, [graph, v.testCases, bottleneck, desktop, selection, hasRun, asking, runNodes]);

  const edit = (sdmId: string, fn: (e: BoardElement) => BoardElement) => {
    const el = elements.find((e) => !e.isDeleted && sdmOf(e).id === sdmId);
    if (el) handle.current?.patch(el.id, fn);
  };
  const open = selection && selection.elementId !== dismissed ? selection : null;
  const node = open?.kind === "node" ? graph.nodes.find((n) => n.id === open.sdmId) : undefined;
  const edge = open?.kind === "edge" ? graph.edges.find((e) => e.id === open.sdmId) : undefined;

  const chips = useMemo(() => requirementChips(v.testCases, costed), [v.testCases, costed]);
  const stale = !!ran && hashOf(ran) !== hashOf(graph);
  const states = chipStates(chips, v.testCases, feedback?.value.results);
  const line = variantLine(problem, values);
  const passedNow = !!feedback && !feedback.unchanged && feedback.value.passed;
  const locked = !showApproaches(feedback?.value.passed, revealed);
  const f = feedback?.value;
  const top = f?.results[0]?.nodes.find((n) => n.bottleneck);
  const missed = feedback?.guess && feedback.guess.actual && bigMiss(feedback.guess) && Math.max(feedback.guess.actual.p99Ms / feedback.guess.guess!.p99Ms, feedback.guess.guess!.p99Ms / feedback.guess.actual.p99Ms) > 3;
  const nodesForGuess = graph.nodes.filter((n) => n.type !== "client").map((n) => ({ id: n.id, label: label(n.id) }));
  const limit = v.testCases[0].invariants.find((i) => i.kind === "p99_below");

  const drawer = asking ? (
    <section aria-label="Results" className="border-t-2 border-ink bg-paper">
      <GuessPanel nodes={nodesForGuess} op={predictionOp(v.testCases[0])} onDone={asking} />
    </section>
  ) : checking ? (
    <section aria-label="Results" className="border-t-2 border-ink bg-paper px-5 py-4"><p className="t-ui text-muted" aria-live="polite">Running your design on each load</p></section>
  ) : f ? (
    <ResultsDrawer
      passed={f.passed}
      title={f.title ?? (feedback.unchanged ? "The design you started with" : "A design of your own")}
      next={nextAction(f, label)}
      asks={interviewerAsks(f, label)}
      bottleneck={top ? `${label(top.id)} at ${Math.round(top.utilisation * 100)}%` : null}
      terms={terms}
      aside={missed && !feedback.unchanged ? <ExplainBack key={`missed-${runCount}`} problemId={problem.id} trigger="prediction_missed" design={{ graph: feedback.graph }} values={values} prediction={{ op: feedback.guess!.op, p99Ms: feedback.guess!.guess!.p99Ms }} terms={terms} /> : undefined}
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {feedback.guess?.guess && feedback.guess.actual && (
          <p className="t-ui">You guessed <span className="num">{Math.round(feedback.guess.guess.p99Ms)} ms</span> for the p99 and {label(feedback.guess.guess.nodeId)} as the busiest; it was <span className="num">{Math.round(feedback.guess.actual.p99Ms)} ms</span> and {label(feedback.guess.actual.nodeId)}.</p>
        )}
        {problem.approaches.length > 0 && <ApproachCard feedback={f} unchanged={feedback.unchanged} terms={terms} onCompare={onCompare} replay={{ graph: feedback.graph, labelOf: label, downOf: (id) => { const p = problem.approaches.flatMap((a) => a.probes).find((x) => x.id === id); return p ? downNodes(feedback.graph, p) : []; } }} />}
        {f.results[0] && <Workings graph={feedback.graph} testCase={v.testCases[0]} result={f.results[0]} labelOf={label} maxRequests={RUN_REQUESTS} />}
      </div>
    </ResultsDrawer>
  ) : error ? (
    <p role="alert" className="t-ui border-t border-grid-major px-5 py-3 text-bad">{error}</p>
  ) : undefined;

  const approaches = problem.approaches.length === 0 ? undefined : locked ? (
    <LockedApproaches onShow={() => { setRevealed(true); check(); }} />
  ) : (
    <div className="grid gap-6">
      {problem.approaches.some((a) => a.graph) && (
        <section aria-label="Approach race" className="grid gap-2">
          <h2 className="t-title">Yours against each approach</h2>
          <Race problem={problem} values={values} race={race} costed={costed} limitMs={limit?.kind === "p99_below" ? limit.ms : undefined} mine={f && !feedback.unchanged ? racePoint("mine", "Your design", f.results[0], true) : undefined} />
        </section>
      )}
      {passedNow && <ExplainBack key={`solved-${runCount}`} problemId={problem.id} trigger="solved" design={{ graph: feedback.graph }} values={values} terms={terms} />}
      <Reveal problem={problem} yours={f?.match.kind === "other" ? undefined : f?.match.id} why={why} terms={terms} onCompare={onCompare} stacked />
      {frame?.next && <NextProblem next={frame.next} />}
    </div>
  );

  return (
    <>
      <Workspace
        frame={frame ?? frameFor(problem)}
        ws={ws}
        hints={
          <div className="grid gap-4">
            {line && <p className="t-ui border-s-2 border-accent ps-3">{line}</p>}
            {!passedNow ? <StuckButton problemId={problem.id} design={() => (graph.nodes.length ? { graph } : null)} values={values} terms={terms} onRung={(r) => setRung((x) => Math.max(x, r))} /> : <p className="t-ui text-muted">Solved. The approaches are open.</p>}
          </div>
        }
        approaches={approaches}
        approachesLocked={locked}
        runs={<RunsList runs={log} />}
        rail={<Palette rail labelled palette={problem.palette} onAdd={(t) => handle.current?.add(t)} />}
        board={
          <LeanBoard>
            {initial && <WhiteboardLoader key={initial.n} initial={initial.elements} utilisation={util} bottleneckGlow={bottleneck !== null} onGraph={onGraph} onSelect={onSelect} onDrill={() => {}} onHandle={onHandle} reducedMotion={reduced} readBack={readBack.props} />}
            <PhoneAdd open={adding} onOpen={setAdding} palette={problem.palette} onAdd={(t) => { handle.current?.add(t); setAdding(false); }} />
          </LeanBoard>
        }
        inspector={node ? (
          <>
            <NodePanel node={node} hit={hitsOf(graph, work).get(node.id)} label={label(node.id)} util={util[node.id]?.u} onProfile={(p) => edit(node.id, (e) => patchSdm(e, { profile: p }))} onParam={(k, x) => edit(node.id, (e) => patchParams(e, k, x))} />
            <CacheLabButton problem={problem} node={node} board={key} seed={seed || 1} onParams={(params) => edit(node.id, (e) => patchSdm(e, { params }))} />
          </>
        ) : edge && open ? (
          <EdgeInspector edge={edge} fromLabel={label(edge.from)} toLabel={label(edge.to)} fromType={graph.nodes.find((n) => n.id === edge.from)?.type} toType={graph.nodes.find((n) => n.id === edge.to)?.type} inferred={inferredCacheAside(elements, graph).get(edge.id)} onPatch={(p) => handle.current?.patch(open.elementId, (e) => patchSdm(e, p))} />
        ) : null}
        inspectorLabel={edge ? "Arrow" : "Component"}
        onCloseInspector={() => setDismissed(open?.elementId ?? null)}
        bar={
          <RunBar
            chips={states} testCases={v.testCases} onRun={() => void run()} busy={checking} disabled={asking !== null} label={asking ? "Answer above" : undefined} ran={!!feedback} stale={stale}
            note={refusal ? <p role="status" className="t-caption text-bad">{refusal}</p> : stray.length ? <LeftOutNote items={stray} onShow={showElement} /> : boardWarnings.length ? <p className="t-caption">{boardWarnings[0]}</p> : null}
            extra={<>
              <button type="button" onClick={() => void reset()} className="min-h-11 shrink-0 rounded-lg px-3 text-sm font-medium text-muted transition-colors duration-150 hover:text-ink motion-reduce:transition-none">Start again</button>
              <DesignRunButton graph={graph} testCases={v.testCases} traffic={problem.lab?.cache} seed={seed || 1} labelOf={label} disabled={asking !== null} leftOut={stray} onShowElement={showElement} />
            </>}
          />
        }
        phoneBar={<PhoneRunBar chips={states} onRun={() => void run()} busy={checking} disabled={asking !== null} label={asking ? "Answer above" : undefined} ran={!!feedback} extra={<DesignRunButton graph={graph} testCases={v.testCases} traffic={problem.lab?.cache} seed={seed || 1} labelOf={label} disabled={asking !== null} leftOut={stray} onShowElement={showElement} />} />}
        drawer={drawer}
      />
      {compared && shown && (
        <SplitView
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
    </>
  );
}

function stale0(ran: DesignGraph, now: DesignGraph) {
  return hashOf(ran) !== hashOf(now);
}

// Phones keep labels readable rather than fitting a long design into 390px.
const phoneZoom = () => (window.matchMedia?.("(min-width: 1024px)").matches === false ? 0.6 : undefined);
