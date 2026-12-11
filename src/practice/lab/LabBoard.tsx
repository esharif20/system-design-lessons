"use client";
// A lab-graded problem (grading "lab", GH-86) in the practice workspace: the Postgres lab takes the
// board's place. The learner switches indexes on and off; each change runs EXPLAIN, and the checks
// read its counts and plan steps. "Check" records the attempt and names the approach it matches.
import { useCallback, useMemo, useState } from "react";
import { LAB_CASE, type Problem, type TestCase } from "@/src/contracts";
import type { Terms } from "@/src/explainer/parse";
import { candidatesOf, checkLab, classifyLab, queryFor, type LabVerdict } from "@/src/labs/grade";
import { useAttempt } from "../attempts";
import { saveResult } from "../progress";
import { Prose } from "../Prose";
import { Reveal } from "../Reveal";
import { showApproaches } from "../showApproaches";
import { frameFor, NextProblem } from "../workspace/parts";
import type { ChipState } from "../workspace/requirements";
import { ResultsDrawer } from "../workspace/ResultsDrawer";
import { PhoneRunBar, RunBar } from "../workspace/RunBar";
import { RunsList } from "../workspace/RunsList";
import { addRun, sessionStore, useSessionRuns } from "../workspace/sessionRuns";
import { LockedApproaches, useWorkspace, Workspace, type Frame } from "../workspace/Workspace";
import type { LsmSettings } from "@/src/contracts";
import type { LsmCounters } from "@/src/labs/lsm";
import { checkLsm, classifyLsm, settingsOf, workloadOf } from "@/src/labs/lsmGrade";
import { LsmLab } from "./LsmLab";
import { nameOf, PgLab } from "./PgLab";
import type { PgRun } from "./usePgRun";

const CASES = [{ id: LAB_CASE, label: "Postgres" }] as unknown as TestCase[];

// Until the learner acts (`acted`), a verdict shows its value but no pass or fail: the starting
// settings' own run is the problem's, not their answer, and should not open in red.
export function labChips(problem: Pick<Problem, "labChecks">, verdicts?: LabVerdict[] | null, acted = true): ChipState[] {
  return problem.labChecks.map((c) => {
    const v = verdicts?.find((x) => x.id === c.id);
    return { key: `${LAB_CASE}:${c.id}`, testCaseId: LAB_CASE, invariantId: c.id, kind: "throughput_at_least", label: c.label, status: v && acted ? (v.passed ? "pass" : "fail") : "idle", ...(v?.actual && { actual: v.actual }) };
  });
}

export function LabBoard({ problem, terms, frame }: { problem: Problem; terms: Terms; frame?: Frame }) {
  const ws = useWorkspace();
  const { record } = useAttempt(problem);
  const log = useSessionRuns(problem.id);
  // The latest run from either lab, already checked and recognised; "Check" records it.
  const [latest, setLatest] = useState<Graded | null>(null);
  const [checked, setChecked] = useState<Graded | null>(null);
  const [revealed, setRevealed] = useState(false);
  const pg = problem.lab?.pg;
  const lsm = problem.lab?.lsm;
  const spec = useMemo(() => (pg ? { ...pg, indexes: candidatesOf(problem) } : null), [pg, problem]);
  const lsmSpec = useMemo(() => (lsm ? { workload: workloadOf(problem), start: settingsOf(problem) } : null), [lsm, problem]);
  const queryOf = useCallback((chosen: string[]) => queryFor(problem, chosen), [problem]);
  // The first run is of the starting settings; any later one follows a change the learner made.
  const [runs, setRuns] = useState(0);
  const onPg = useCallback((run: PgRun) => {
    setRuns((n) => n + 1);
    setLatest({ verdicts: checkLab(problem.labChecks, run.explained), match: classifyLab(problem, run.indexes).match, own: `Your own choice: ${run.indexes.map(nameOf).join(", ") || "no index"}` });
  }, [problem]);
  const onLsm = useCallback((settings: LsmSettings, counters: LsmCounters) => {
    setRuns((n) => n + 1);
    setLatest({ verdicts: checkLsm(problem.labChecks, counters), match: classifyLsm(problem, settings).match, own: "Settings of your own" });
  }, [problem]);
  const live = latest?.verdicts ?? null;

  function check() {
    if (!latest) return;
    const { verdicts, match } = latest;
    const passed = verdicts.every((v) => v.passed);
    setChecked(latest);
    saveResult(problem.id, match.kind === "approach" ? match.id : null, passed);
    record(passed);
    const title = titleOf(problem, match.id);
    addRun(sessionStore(), problem.id, { passed, met: verdicts.filter((v) => v.passed).length, total: verdicts.length, ...(title ? { title } : {}) });
    ws.setPhone("result");
    if (passed) {
      ws.setTab("approaches");
      ws.setOpen(true);
    }
  }

  const passed = !!checked && checked.verdicts.every((v) => v.passed);
  const stale = !!checked && checked !== latest;
  const locked = !showApproaches(passed && !stale, revealed);
  const chips = labChips(problem, live, !!checked || runs > 1);
  const busy = false;
  const disabled = !latest;
  const label = checked ? "Check again" : "Check";

  return (
    <Workspace
      frame={frame ?? frameFor(problem)}
      ws={ws}
      approaches={locked ? <LockedApproaches onShow={() => setRevealed(true)} /> : (
        <div className="grid gap-6">
          <Reveal problem={problem} yours={checked?.match.kind === "approach" ? checked.match.id : undefined} why={{}} terms={terms} stacked />
          {frame?.next && <NextProblem next={frame.next} />}
        </div>
      )}
      approachesLocked={locked}
      runs={<RunsList runs={log} />}
      board={
        <div className="absolute inset-0 overflow-y-auto p-3 md:p-5">
          {spec ? (
            <PgLab lab={spec} queryOf={queryOf} onRun={onPg} title="Postgres, on your machine" />
          ) : lsm ? (
            <LsmLab workload={lsmSpec!.workload} start={lsmSpec!.start} controls={lsm.controls} onRun={onLsm} title="A storage engine, on your machine" />
          ) : null}
        </div>
      }
      bar={
        <RunBar
          chips={chips} testCases={CASES} onRun={check} busy={busy} ran={!!checked} stale={stale} disabled={disabled} label={label}
          note={!latest ? <p className="t-caption">{pg ? "Load Postgres, then choose indexes. Each choice runs EXPLAIN; Check records it." : "Change the engine's settings. Each change reruns the workload; Check records it."}</p> : null}
        />
      }
      phoneBar={<PhoneRunBar chips={chips} onRun={check} busy={busy} ran={!!checked} disabled={disabled} label={label} />}
      resultEmpty={pg ? "Load Postgres, pick indexes and check to see which design yours is." : "Change the settings and check to see which design yours is."}
      drawer={checked ? (
        <ResultsDrawer
          passed={passed}
          title={titleOf(problem, checked.match.id) ?? checked.own}
          next={passed ? { md: "It meets every check. Open Approaches to see how it compares with the others.", tone: "done" } : { md: nextLine(checked.verdicts), tone: "fix" }}
          terms={terms}
        >
          <div className="grid gap-3">
            <Prose md={whyOf(problem, checked.match.id) ?? "Not one of the designs this problem knows. The checks still say what it did."} terms={terms} />
            <ul className="t-ui grid gap-1">
              {checked.verdicts.map((v) => (
                <li key={v.id} className={v.passed ? "text-good" : "text-bad"}>{v.passed ? "✓" : "✗"} {v.label}</li>
              ))}
            </ul>
          </div>
        </ResultsDrawer>
      ) : undefined}
    />
  );
}

type Graded = { verdicts: LabVerdict[]; match: ReturnType<typeof classifyLab>["match"]; own: string };

const titleOf = (p: Problem, id: string) => [...p.approaches, ...p.wrong].find((d) => d.id === id)?.title;
function whyOf(p: Problem, id: string) {
  const w = p.wrong.find((d) => d.id === id);
  if (w) return w.whyMd;
  return p.approaches.find((d) => d.id === id)?.tradeoffsMd;
}
const nextLine = (vs: LabVerdict[]) => `Not yet: ${vs.filter((v) => !v.passed).map((v) => v.label.charAt(0).toLowerCase() + v.label.slice(1)).join("; ")}.`;
