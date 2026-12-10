"use client";
// The Run step of a scenario graded by model (ADR 0009): there is no traffic to simulate, so running
// counts what each operation costs on the learner's data model and marks what code can mark.
import { conceptIn, type Revisit } from "@/src/explainer/links";
import { RevisitLink } from "@/src/explainer/Revisit";
import { useState } from "react";
import type { DataModel, ScenarioPublic } from "@/src/contracts/scenario";
import { countCosts } from "@/src/sim/counts";
import { checkModel, type ModelCheck } from "./modelCheck";
import { CountCharts, CountsTable, OURS_NOTE } from "./ModelResults";

type Props = {
  scenario: Pick<ScenarioPublic, "id" | "workload" | "charts" | "domain"> & { revisit?: Revisit[] };
  model: DataModel | null;
  warnings: string[];
  check?: typeof checkModel; // tests pass their own
};

export function nextStepLine(r: ModelCheck): string {
  const failing = r.requirements.find((x) => !x.pass);
  return failing
    ? `Next: change where this data lives or how it is stored, then run again. First to fix: ${failing.check}`
    : "Next: go to Reason, say why you chose this, and submit.";
}

export function ModelRun({ scenario, model, warnings, check = checkModel }: Props) {
  const [ran, setRan] = useState<{ model: DataModel; result: ModelCheck } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const stale = ran !== null && JSON.stringify(ran.model) !== JSON.stringify(model);

  async function run() {
    if (!model) return;
    setBusy(true);
    setFailed(false);
    try {
      setRan({ model, result: await check(scenario.id, model) });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Run results" className="max-h-[50%] shrink-0 sm:max-h-[max(14rem,calc(100%-32rem))] overflow-y-auto border-t border-accent bg-paper p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button type="button" onClick={run} disabled={busy || !model} className="min-h-11 shrink-0 rounded-[10px] bg-accent px-4 text-base font-semibold text-paper disabled:opacity-50 sm:text-sm">
          {busy ? "Counting" : "Run my design"}
        </button>
        <p role="status" className="t-ui">
          {failed ? "The run did not finish. Try again."
            : stale ? "Your design has changed since this run. Run it again."
            : ran ? nextStepLine(ran.result)
            : model ? "Count what each operation costs and check the requirements."
            : "Put each entity in a database first, then run."}
        </p>
      </div>
      {warnings.length > 0 && (
        <ul aria-label="Still to choose" className="t-caption mt-2 !text-[#7a5200]">
          {warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}
      {ran && (
        <div className="mt-4 space-y-4">
          <ul aria-label="Requirement checks" className="space-y-2">
            {ran.result.requirements.map((r) => (
              <li key={r.id} className={`t-ui flex items-start justify-between gap-3 rounded-lg px-3 py-2 ${r.pass ? "bg-[#eaf6ee]" : "bg-[#fcefe8]"}`}>
                <span className="min-w-0">
                  {r.check}<span className="t-caption block">{r.critique}</span>
                  {!r.pass && (() => { const link = conceptIn(`${r.check} ${r.critique ?? ""}`, scenario.revisit ?? []); return link && <RevisitLink link={link} />; })()}
                </span>
                <strong className={`shrink-0 ${r.pass ? "text-good" : "text-bad"}`}>{r.pass ? "Pass" : "Fail"}</strong>
              </li>
            ))}
            {ran.result.onSubmit.map((r) => (
              <li key={r.id} className="t-ui flex items-start justify-between gap-3 rounded-lg border border-grid-major px-3 py-2">
                <span className="min-w-0">{r.check}</span>
                <span className="t-caption shrink-0">Graded on submit</span>
              </li>
            ))}
          </ul>
          <p className="t-caption">{OURS_NOTE}</p>
          <CountsTable mine={countCosts(ran.model, scenario.workload ?? [])} refs={[]} />
          <CountCharts scenario={scenario} mine={ran.model} refs={[]} />
        </div>
      )}
    </section>
  );
}
