import { SignalsPanel } from "./SignalsPanel";
import type { DataModel, GradeResponse } from "@/src/contracts";
import { conceptIn } from "@/src/explainer/links";
import { RevisitLink } from "@/src/explainer/Revisit";
import { ModelResults, type ModelScenario } from "./ModelResults";
import { structureStars } from "./runs";

const Star = ({ on, gold }: { on: boolean; gold?: boolean }) => (
  <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden className={gold ? "text-[#e0a100]" : on ? "text-[#004add]" : "text-neutral-300"}>
    <path fill="currentColor" d="m12 2 3 6.6 7 .8-5.2 4.8 1.5 7L12 17.600 5.700 21.200l1.500-7L2 9.400l7-.8z" />
  </svg>
);

// Two gradings, kept apart: structure (code, stars) and details and reasoning (written critiques).
// `scenario` and `dataModel` (your submitted model) fill in references and charts for a scenario
// graded by model (ADR 0009); a simulator scenario needs neither.
export function EndScreen({ grade, bestReferenceId, nodeLabel, scenario, dataModel }: { grade: GradeResponse; bestReferenceId?: string; nodeLabel: (id: string) => string; scenario?: ModelScenario; dataModel?: DataModel | null }) {
  const s = structureStars(grade.code, bestReferenceId);
  return (
    <div className="space-y-6">
      <SignalsPanel grade={grade} />
      <section aria-labelledby="structure">
        <h2 id="structure" className="font-[family-name:var(--font-display)] text-[1.625rem] font-normal leading-tight tracking-[-0.015em]">Structure</h2>
        <p className="mt-1 text-xs text-neutral-500">
          {grade.code.model ? "Marked by code from your estimates, your data model's counts and the questions you asked." : "Marked by code from your estimates, the test cases and the questions you asked."}
        </p>
        <div className="mt-2 flex items-center gap-1" role="img" aria-label={`${s.stars} of 3 stars${s.gold ? ", plus a gold star for beating the best reference" : ""}`}>
          {[0, 1, 2].map((i) => <Star key={i} on={i < s.stars} />)}
          {s.gold && <><span className="mx-1 text-neutral-300">+</span><Star on gold /></>}
        </div>
        {s.gold && <p className="mt-1 text-sm text-[#9a6700]">Gold star: your design beat the best reference in most runs.</p>}
        <ul className="mt-3 space-y-1 text-sm">
          {s.parts.map((p) => <li key={p.label} className="flex justify-between border-b border-neutral-200 py-1"><span>{p.label}</span><span className="font-mono tabular-nums">{p.got}/{p.of}</span></li>)}
        </ul>
        {grade.code.model && <div className="mt-4"><ModelResults model={grade.code.model} scenario={scenario} mine={dataModel} /></div>}
      </section>
      <section aria-labelledby="details">
        <h2 id="details" className="font-[family-name:var(--font-display)] text-[1.625rem] font-normal leading-tight tracking-[-0.015em]">Details and reasoning</h2>
        <p className="mt-1 inline-block border border-neutral-400 px-2 py-0.5 text-[13px] font-medium text-neutral-600">Unvalidated: an AI grader, not yet calibrated{grade.rubric.some((r) => r.by === "code") ? ", except lines marked by code" : ""}</p>
        <ul className="mt-3 space-y-3">
          {grade.rubric.map((r) => (
            <li key={r.id} className={`border-l-2 pl-3 text-sm ${r.pass ? "border-green-700" : "border-orange-700"}`}>
              <p className="font-medium">{r.pass ? "Met" : "Not yet"}{r.component && <span className="ml-2 font-mono text-[11px] font-normal text-neutral-500">on {nodeLabel(r.component)}</span>}{r.by === "code" && <span className="ml-2 text-[11px] font-normal text-neutral-500">marked by code</span>}</p>
              <p className="mt-0.5 text-neutral-700">{r.critique}</p>
              {r.bar && <p className="mt-0.5 text-neutral-600"><span className="font-medium">What a pass looks like: </span>{r.bar}</p>}
              {/* The grade has no concept field, so it is read from the check's id and the critique. */}
              {!r.pass && (() => { const link = conceptIn(`${r.id.replaceAll("_", " ")}. ${r.critique}`, scenario?.revisit ?? []); return link && <RevisitLink link={link} />; })()}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
