"use client";
// A count-graded problem's board (GH-65) in the practice workspace (GH-83): the chapter 2 capstones'
// data-model editor. Cards stand for the domain's entities; the learner puts each in a database and
// says how its relationships are kept. Checking counts what each operation costs (src/sim/counts.ts)
// and names the approach it matches.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Problem, TestCase } from "@/src/contracts";
import type { Terms } from "@/src/explainer/parse";
import { modelFeedback, type ModelFeedback } from "@/src/problems/model";
import { boardToModel, nodeLabels, patchEntity, patchStoreKind, sdmOf, storesOnBoard, type BoardElement } from "@/src/scenario/board";
import { TYPE_LABEL } from "@/src/scenario/componentMeta";
import { LiveCounts } from "@/src/scenario/ModelResults";
import { Palette } from "@/src/scenario/Palette";
import { load, save } from "@/src/scenario/persist";
import { useReducedMotion } from "@/src/scenario/useReducedMotion";
import type { BoardHandle, EntitySelection, Selection } from "@/src/scenario/Whiteboard";
import { WhiteboardLoader } from "@/src/scenario/WhiteboardLoader";
import { storeKindOf, entityOf } from "@/src/whiteboard/toModel";
import { ApproachCard } from "./ApproachCard";
import { useAttempt } from "./attempts";
import { saveResult } from "./progress";
import { Reveal } from "./Reveal";
import { showApproaches } from "./showApproaches";
import { ExplainBack, StuckButton } from "./Tutor";
import { EntityPanel, StorePanel } from "./workspace/EntityPanel";
import { frameFor, LeanBoard, NextProblem, PhoneAdd } from "./workspace/parts";
import { COUNTS_CASE, countChips } from "./workspace/requirements";
import { interviewerAsks, nextAction, ResultsDrawer } from "./workspace/ResultsDrawer";
import { PhoneRunBar, RunBar } from "./workspace/RunBar";
import { RunsList } from "./workspace/RunsList";
import { addRun, sessionStore, useSessionRuns } from "./workspace/sessionRuns";
import { LockedApproaches, useWorkspace, Workspace, type Frame } from "./workspace/Workspace";
import { INSPECTOR_PX } from "./workspace/parts";

const boardKey = (id: string) => `problem:${id}`;
const NO_UTIL = {};
const COUNTS = [{ id: COUNTS_CASE, label: "Counts" }] as unknown as TestCase[];

export function ModelBoard({ problem, terms, check = modelFeedback, frame }: { problem: Problem; terms: Terms; check?: typeof modelFeedback; frame?: Frame }) {
  const reduced = useReducedMotion();
  const ws = useWorkspace();
  const domain = problem.domain!;
  const { record } = useAttempt(problem);
  // Rendered on the client only (the page loads it after hydration), so the saved board is read once.
  const [initial, setInitial] = useState(() => ({ n: 0, elements: typeof window === "undefined" ? [] : load(window.localStorage, boardKey(problem.id)).elements }));
  const [elements, setElements] = useState<readonly BoardElement[]>([]);
  const [selection, setSelection] = useState<Selection>(null);
  const [entity, setEntity] = useState<EntitySelection>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ value: ModelFeedback; model: string } | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [runs, setRuns] = useState(0);
  const [rung, setRung] = useState(0);
  const log = useSessionRuns(problem.id);
  const [adding, setAdding] = useState(false);
  const handle = useRef<BoardHandle | null>(null);


  const onGraph = useCallback(
    (_g: unknown, _w: string[], els: readonly BoardElement[]) => {
      setElements((prev) => (prev.length === els.length && prev.every((e, i) => e === els[i]) ? prev : els));
      save(window.localStorage, boardKey(problem.id), { elements: els.filter((e) => !e.isDeleted) });
    },
    [problem.id],
  );
  const onHandle = useCallback((h: BoardHandle) => { handle.current = h; }, []);
  const onSelect = useCallback((s: Selection) => { setSelection(s); setDismissed(null); }, []);
  // The floating inspector sits over the board's right edge; a card selected under it slides clear.
  const onEntity = useCallback((e: EntitySelection) => {
    setEntity(e);
    setDismissed(null);
    if (e && window.matchMedia?.("(min-width: 1024px)").matches) requestAnimationFrame(() => handle.current?.keepClear?.(e.elementId, INSPECTOR_PX));
  }, []);

  const model = useMemo(() => boardToModel(elements, domain), [elements, domain]);
  const label = useMemo(() => nodeLabels(elements, () => TYPE_LABEL.database), [elements]);
  const entityEl = entity ? elements.find((e) => e.id === entity.elementId && !e.isDeleted) : undefined;
  const storeEl = selection?.kind === "node" ? elements.find((e) => !e.isDeleted && sdmOf(e).id === selection.sdmId && sdmOf(e).type === "database") : undefined;
  const stale = feedback !== null && feedback.model !== JSON.stringify(model.model);
  const shownEntity = entityEl && entityEl.id !== dismissed && entityOf(entityEl) ? entityEl : undefined;
  const shownStore = !shownEntity && storeEl && storeEl.id !== dismissed ? storeEl : undefined;

  function run() {
    const value = check(problem, model.model);
    setRuns((n) => n + 1);
    setFeedback({ value, model: JSON.stringify(model.model) });
    saveResult(problem.id, value.match.kind === "approach" ? value.match.id : null, value.passed);
    if (!value.error) record(value.passed, rung);
    addRun(sessionStore(), problem.id, { passed: value.passed, met: value.checks.filter((c) => c.pass).length, total: problem.checks.length, ...(value.title ? { title: value.title } : {}) });
    ws.setPhone("result");
    if (value.passed) {
      ws.setTab("approaches");
      ws.setOpen(true);
    }
  }

  function reset() {
    save(window.localStorage, boardKey(problem.id), { elements: [] });
    setInitial((i) => ({ n: i.n + 1, elements: [] }));
    setSelection(null);
    setEntity(null);
    setFeedback(null);
  }

  const chips = countChips(problem.checks, feedback?.value.checks);
  const f = feedback?.value;
  const locked = !showApproaches(f?.passed, revealed);
  const solved = !!f?.passed && !stale;

  return (
    <Workspace
      frame={frame ?? frameFor(problem)}
      ws={ws}
      hints={!solved ? <StuckButton problemId={problem.id} design={() => (model.model ? { model: model.model } : null)} terms={terms} onRung={(r) => setRung((x) => Math.max(x, r))} /> : <p className="t-ui text-muted">Solved. The approaches are open.</p>}
      approaches={locked ? <LockedApproaches onShow={() => setRevealed(true)} /> : (
        <div className="grid gap-6">
          {solved && <ExplainBack key={`solved-${runs}`} problemId={problem.id} trigger="solved" design={{ model: model.model }} terms={terms} />}
          <Reveal problem={problem} yours={f?.match.kind === "other" ? undefined : f?.match.id} why={{}} terms={terms} stacked />
          {frame?.next && <NextProblem next={frame.next} />}
        </div>
      )}
      approachesLocked={locked}
      runs={<RunsList runs={log} />}
      rail={<Palette rail labelled palette={problem.palette} onAdd={(t) => handle.current?.add(t)} />}
      board={
        <LeanBoard>
          <WhiteboardLoader key={initial.n} initial={initial.elements} utilisation={NO_UTIL} bottleneckGlow={false} onGraph={onGraph} onSelect={onSelect} onDrill={() => {}} domain={domain} onEntity={onEntity} onHandle={onHandle} reducedMotion={reduced} />
          <PhoneAdd open={adding} onOpen={setAdding} palette={problem.palette} onAdd={(t) => { handle.current?.add(t); setAdding(false); }} />
        </LeanBoard>
      }
      inspector={shownEntity ? (
        <EntityPanel entityId={entity!.entityId} domain={domain} card={entityOf(shownEntity)!} stores={storesOnBoard(elements, label)} onPatch={(p) => handle.current?.patch(shownEntity.id, (e) => patchEntity(e, p))} />
      ) : shownStore ? (
        <StorePanel label={label(String(sdmOf(shownStore).id))} kind={storeKindOf(shownStore)} onKind={(k) => handle.current?.patch(shownStore.id, (e) => patchStoreKind(e, k))} />
      ) : null}
      inspectorLabel={shownEntity ? "Entity" : "Database"}
      onCloseInspector={() => setDismissed(shownEntity?.id ?? shownStore?.id ?? null)}
      bar={
        <RunBar
          chips={chips} testCases={COUNTS} onRun={run} busy={false} ran={!!feedback} stale={stale} disabled={!model.model} label={feedback ? "Check again" : "Check"}
          note={!model.model ? <p className="t-caption">Put an entity in a database first: select a card, then choose where it is kept.</p> : null}
          extra={<button type="button" onClick={reset} className="min-h-11 shrink-0 rounded-lg px-3 text-sm font-medium text-muted transition-colors duration-150 hover:text-ink motion-reduce:transition-none">Start again</button>}
        />
      }
      phoneBar={<PhoneRunBar chips={chips} onRun={run} busy={false} ran={!!feedback} disabled={!model.model} label={feedback ? "Check again" : "Check"} why="Put an entity in a database first: select a card, then choose where it is kept." />}
      resultEmpty="Check your data model to see what each operation costs."
      drawer={f ? (
        <ResultsDrawer passed={f.passed} title={f.title ?? "A data model of your own"} next={nextAction(f)} asks={interviewerAsks(f)} terms={terms}>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
            <ApproachCard feedback={f} unchanged={false} terms={terms} />
            <div className="overflow-x-auto"><LiveCounts model={model.model} scenario={problem} warnings={model.warnings} /></div>
          </div>
        </ResultsDrawer>
      ) : undefined}
    />
  );
}
