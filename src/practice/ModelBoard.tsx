"use client";
// A count-graded problem's board (GH-65): the chapter 2 capstones' data-model editor. Cards stand for
// the domain's entities; the learner puts each in a database and says how its relationships are kept.
// Checking counts what each operation costs (src/sim/counts.ts) and names the approach it matches.
import { useCallback, useMemo, useRef, useState } from "react";
import type { Problem } from "@/src/contracts";
import type { Terms } from "@/src/explainer/parse";
import { modelFeedback, type ModelFeedback } from "@/src/problems/model";
import { boardToModel, nodeLabels, patchEntity, patchStoreKind, sdmOf, storesOnBoard, type BoardElement } from "@/src/scenario/board";
import { TYPE_LABEL } from "@/src/scenario/componentMeta";
import { EntityInspector, StoreKind } from "@/src/scenario/ModelInspector";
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

const boardKey = (id: string) => `problem:${id}`;
const NO_UTIL = {};

export function ModelBoard({ problem, terms, check = modelFeedback }: { problem: Problem; terms: Terms; check?: typeof modelFeedback }) {
  const reduced = useReducedMotion();
  const domain = problem.domain!;
  const { record } = useAttempt(problem);
  // Rendered on the client only (the page loads it after hydration), so the saved board is read once.
  const [initial, setInitial] = useState(() => ({ n: 0, elements: typeof window === "undefined" ? [] : load(window.localStorage, boardKey(problem.id)).elements }));
  const [elements, setElements] = useState<readonly BoardElement[]>([]);
  const [selection, setSelection] = useState<Selection>(null);
  const [entity, setEntity] = useState<EntitySelection>(null);
  const [feedback, setFeedback] = useState<{ value: ModelFeedback; model: string } | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [runs, setRuns] = useState(0);
  const handle = useRef<BoardHandle | null>(null);

  const onGraph = useCallback(
    (_g: unknown, _w: string[], els: readonly BoardElement[]) => {
      setElements((prev) => (prev.length === els.length && prev.every((e, i) => e === els[i]) ? prev : els));
      save(window.localStorage, boardKey(problem.id), { elements: els.filter((e) => !e.isDeleted) });
    },
    [problem.id],
  );
  const onHandle = useCallback((h: BoardHandle) => { handle.current = h; }, []);

  const model = useMemo(() => boardToModel(elements, domain), [elements, domain]);
  const label = useMemo(() => nodeLabels(elements, () => TYPE_LABEL.database), [elements]);
  const entityEl = entity ? elements.find((e) => e.id === entity.elementId && !e.isDeleted) : undefined;
  const storeEl = selection?.kind === "node" ? elements.find((e) => !e.isDeleted && sdmOf(e).id === selection.sdmId && sdmOf(e).type === "database") : undefined;
  const stale = feedback !== null && feedback.model !== JSON.stringify(model.model);

  function run() {
    const value = check(problem, model.model);
    setRuns((n) => n + 1);
    setFeedback({ value, model: JSON.stringify(model.model) });
    saveResult(problem.id, value.match.kind === "approach" ? value.match.id : null, value.passed);
    if (!value.error) record(value.passed);
  }

  function reset() {
    save(window.localStorage, boardKey(problem.id), { elements: [] });
    setInitial((i) => ({ n: i.n + 1, elements: [] }));
    setSelection(null);
    setEntity(null);
    setFeedback(null);
  }

  return (
    <div className="grid gap-6">
      <section aria-label="Board" className="overflow-hidden rounded-[10px] border border-grid-major bg-paper">
        <div className="flex flex-col md:flex-row">
          <div className="hidden shrink-0 md:flex">
            <Palette rail palette={problem.palette} onAdd={(t) => handle.current?.add(t)} />
          </div>
          <div className="relative h-[28rem] min-w-0 md:h-[34rem] md:flex-1">
            <WhiteboardLoader key={initial.n} initial={initial.elements} utilisation={NO_UTIL} bottleneckGlow={false} onGraph={onGraph} onSelect={setSelection} onDrill={() => {}} domain={domain} onEntity={setEntity} onHandle={onHandle} reducedMotion={reduced} />
          </div>
          <aside aria-label="Details" className="shrink-0 border-t border-grid-major p-4 md:w-80 md:overflow-y-auto md:border-s md:border-t-0">
            {entityEl && entityOf(entityEl) ? (
              <EntityInspector entityId={entity!.entityId} domain={domain} card={entityOf(entityEl)!} stores={storesOnBoard(elements, label)} onPatch={(p) => handle.current?.patch(entityEl.id, (e) => patchEntity(e, p))} />
            ) : storeEl ? (
              <StoreKind kind={storeKindOf(storeEl)} onKind={(k) => handle.current?.patch(storeEl.id, (e) => patchStoreKind(e, k))} />
            ) : (
              <p className="t-ui text-muted">Add a database, then select each entity card to choose where it lives and how its relationships are kept.</p>
            )}
            <div className="mt-5 border-t border-grid-major pt-4">
              <LiveCounts model={model.model} scenario={problem} warnings={model.warnings} />
            </div>
            <button type="button" onClick={reset} className="mt-4 min-h-11 w-full rounded-lg border border-grid-major px-3 text-sm font-medium text-ink hover:border-ink">Start again</button>
          </aside>
        </div>
        <details className="border-t border-grid-major md:hidden">
          <summary className="min-h-11 cursor-pointer px-4 py-3 text-base font-semibold text-accent">Add a component</summary>
          <Palette sheet palette={problem.palette} onAdd={(t) => handle.current?.add(t)} />
        </details>
        <div className="flex flex-wrap items-center gap-3 border-t border-grid-major p-4">
          <button type="button" onClick={run} disabled={!model.model} className="min-h-11 rounded-lg bg-accent px-5 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50">
            {feedback ? "Check again" : "Check my data model"}
          </button>
          {!model.model && <span className="t-caption">Put an entity in a database first.</span>}
          {stale && <span className="t-caption">The board has changed since this check.</span>}
        </div>
      </section>

      <div aria-live="polite">
        {feedback && <ApproachCard feedback={feedback.value} unchanged={false} terms={terms} />}
      </div>

      {feedback?.value.passed && !stale ? (
        <ExplainBack key={`solved-${runs}`} problemId={problem.id} trigger="solved" design={{ model: model.model }} terms={terms} />
      ) : (
        <StuckButton problemId={problem.id} design={() => (model.model ? { model: model.model } : null)} terms={terms} />
      )}

      {showApproaches(feedback?.value.passed, revealed) ? (
        <Reveal problem={problem} yours={feedback?.value.match.kind === "other" ? undefined : feedback?.value.match.id} why={{}} terms={terms} />
      ) : (
        <button type="button" onClick={() => setRevealed(true)} className="min-h-11 justify-self-start rounded-lg border border-grid-major bg-paper px-4 text-sm font-medium text-ink hover:border-ink">Show the approaches</button>
      )}
    </div>
  );
}
