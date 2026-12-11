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
import { nameOf, PgLab } from "./PgLab";
import type { PgRun } from "./usePgRun";

const CASES = [{ id: LAB_CASE, label: "Postgres" }] as unknown as TestCase[];

export function labChips(problem: Pick<Problem, "labChecks">, verdicts?: LabVerdict[] | null): ChipState[] {
  return problem.labChecks.map((c) => {
    const v = verdicts?.find((x) => x.id === c.id);
    return { key: `${LAB_CASE}:${c.id}`, testCaseId: LAB_CASE, invariantId: c.id, kind: "throughput_at_least", label: c.label, status: v ? (v.passed ? "pass" : "fail") : "idle" };
  });
}

export function LabBoard({ problem, terms, frame }: { problem: Problem; terms: Terms; frame?: Frame }) {
  const ws = useWorkspace();
  const { record } = useAttempt(problem);
  const log = useSessionRuns(problem.id);
  const [latest, setLatest] = useState<PgRun | null>(null);
  const [checked, setChecked] = useState<{ run: PgRun; verdicts: LabVerdict[]; match: ReturnType<typeof classifyLab>["match"] } | null>(null);
  const [revealed, setRevealed] = useState(false);
  const spec = useMemo(() => ({ ...problem.lab!.pg!, indexes: candidatesOf(problem) }), [problem]);
  const queryOf = useCallback((chosen: string[]) => queryFor(problem, chosen), [problem]);
  const live = latest ? checkLab(problem.labChecks, latest.explained) : null;

  function check() {
    if (!latest) return;
    const verdicts = checkLab(problem.labChecks, latest.explained);
    const passed = verdicts.every((v) => v.passed);
    const { match } = classifyLab(problem, latest.indexes);
    setChecked({ run: latest, verdicts, match });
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
  const stale = !!checked && checked.run !== latest;
  const locked = !showApproaches(passed && !stale, revealed);
  const chips = labChips(problem, live);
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
          <PgLab lab={spec} queryOf={queryOf} onRun={setLatest} title="Postgres, on your machine" />
        </div>
      }
      bar={
        <RunBar
          chips={chips} testCases={CASES} onRun={check} busy={busy} ran={!!checked} stale={stale} disabled={disabled} label={label}
          note={!latest ? <p className="t-caption">Load Postgres, then choose indexes. Each choice runs EXPLAIN; Check records it.</p> : null}
        />
      }
      phoneBar={<PhoneRunBar chips={chips} onRun={check} busy={busy} ran={!!checked} disabled={disabled} label={label} />}
      resultEmpty="Load Postgres, pick indexes and check to see which design yours is."
      drawer={checked ? (
        <ResultsDrawer
          passed={passed}
          title={titleOf(problem, checked.match.id) ?? `Your own choice: ${checked.run.indexes.map(nameOf).join(", ") || "no index"}`}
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

const titleOf = (p: Problem, id: string) => [...p.approaches, ...p.wrong].find((d) => d.id === id)?.title;
function whyOf(p: Problem, id: string) {
  const w = p.wrong.find((d) => d.id === id);
  if (w) return w.whyMd;
  return p.approaches.find((d) => d.id === id)?.tradeoffsMd;
}
const nextLine = (vs: LabVerdict[]) => `Not yet: ${vs.filter((v) => !v.passed).map((v) => v.label.charAt(0).toLowerCase() + v.label.slice(1)).join("; ")}.`;
