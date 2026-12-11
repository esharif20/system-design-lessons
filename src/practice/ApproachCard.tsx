// "Your approach": which known design this is, what it trades off, and the probe numbers for it.
import type { DesignGraph } from "@/src/contracts";
import type { Terms } from "@/src/explainer/parse";
import { renderTemplate, type ProblemFeedback } from "@/src/problems/feedback";
import type { ModelFeedback } from "@/src/problems/model";
import { BreakReplay } from "@/src/scenario/BreakReplay";
import { grouped } from "@/src/scenario/runs";
import { Prose } from "./Prose";
import { CompareButton, plain } from "./Reveal";

const LINE = {
  essential: { label: "Fix this", box: "border-bad" },
  actionable: { label: "Try this", box: "border-accent" },
  note: { label: "Worth knowing", box: "border-grid-major" },
} as const;

// Counts can be fractional (fan-outs average out); one decimal place is plenty.
const count = (n: number) => (Number.isInteger(n) ? grouped(n) : n.toLocaleString("en-GB", { maximumFractionDigits: 1 }));

// Simulator problems bring probes and run notes; count problems (GH-65) bring checks and gaps instead.
// `replay` (GH-90): the design that ran and the parts each probe takes down, so a probe plays on it.
export function ApproachCard({ feedback: f, unchanged, terms, onCompare, replay }: { feedback: ProblemFeedback | ModelFeedback; unchanged: boolean; terms: Terms; onCompare?: (approachId: string) => void; replay?: { graph: DesignGraph; downOf: (probeId: string) => string[]; labelOf?: (id: string) => string } }) {
  const model = "checks" in f;
  const title = f.title ?? (model ? "A data model of your own" : unchanged ? "The design you started with" : "A design of your own");
  return (
    <section aria-labelledby="approach-title">
      <h2 id="approach-title" className="t-title">Your approach: {title}</h2>
      <p className={`t-ui mt-1 font-semibold ${f.passed ? "text-good" : "text-bad"}`}>
        {f.passed ? "It meets every requirement." : "It does not meet every requirement yet."}
      </p>
      <div className="t-body mt-3 grid max-w-[68ch] gap-3">
        {/* Trade-offs may quote the design's own numbers; any the run lacks read in words. */}
        {f.tradeoffsMd && <Prose md={plain(renderTemplate(f.tradeoffsMd, f.values).md)} terms={terms} />}
        {f.whyMd && <Prose md={f.whyMd} terms={terms} />}
        {f.match.kind === "other" && (
          <p>{model ? "This data model matches none of the approaches we describe, so there is no written feedback. The counts below still apply." : unchanged ? "Nothing has changed yet. Find what is out of capacity in the run results, then change the design and run it again." : "This design matches none of the approaches we describe, so there is no written feedback. The run results above still apply."}</p>
        )}
      </div>
      {onCompare && !model && f.match.kind === "approach" && <CompareButton onClick={() => onCompare(f.match.id!)} />}
      {model && f.checks.length > 0 && (
        <ul className="mt-4 grid gap-2" aria-label="Checks">
          {f.checks.map((c) => (
            <li key={c.id} className={`t-ui flex flex-wrap justify-between gap-x-3 border-s-4 ps-3 ${c.pass ? "border-good" : "border-bad"}`}>
              <span>{c.label}</span>
              <span className="num">{count(c.actual)} (at most {count(c.max)}) <strong className={c.pass ? "text-good" : "text-bad"}>{c.pass ? "Passed" : "Failed"}</strong></span>
            </li>
          ))}
        </ul>
      )}
      {model && f.gaps.length > 0 && (
        <ul className="t-caption mt-3 text-bad" aria-label="Still to choose">{f.gaps.map((g) => <li key={g}>{g}</li>)}</ul>
      )}
      {f.lines.length > 0 && (
        <ul className="mt-4 grid gap-3">
          {f.lines.map((l, i) => (
            <li key={i} className={`border-s-4 ps-3 ${LINE[l.type].box}`}>
              <strong className="t-label block">{LINE[l.type].label}</strong>
              <Prose md={l.md} terms={terms} />
            </li>
          ))}
        </ul>
      )}
      {!model && f.probes.length > 0 && (
        <>
          <h3 className="t-title mt-5">What happens when it is pushed</h3>
          <ul className="mt-2 grid gap-3">
            {f.probes.map((p) => (
              <li key={p.id} className="rounded-lg border border-grid-major p-3">
                <p className="t-ui font-semibold">
                  {p.label}:{" "}
                  <span className={p.skipped ? "text-muted" : p.passed ? "text-good" : "text-bad"}>
                    {p.skipped ? "does not apply to this design" : p.passed ? "holds" : "breaks"}
                  </span>
                </p>
                {p.result && replay && f.results[0] && (
                  <div className="mt-2"><BreakReplay graph={replay.graph} before={f.results[0]} after={p.result} down={replay.downOf(p.id)} label={p.label} labelOf={replay.labelOf} /></div>
                )}
                {p.result && (
                  <p className="t-caption num mt-1">
                    {Object.entries(p.result.ops).map(([op, m]) => `${op}: p99 ${Math.round(m.p99Ms)} ms, errors ${Math.round(m.errorRate * 1000) / 10}%`).join(" · ")}
                  </p>
                )}
                {!p.skipped && <div className="t-ui mt-1"><Prose md={p.lessonMd} terms={terms} /></div>}
              </li>
            ))}
          </ul>
        </>
      )}
      {!model && f.notes.length > 0 && <ul className="t-caption mt-4">{f.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
    </section>
  );
}
