// "Your approach": which known design this is, what it trades off, and the probe numbers for it.
import type { Terms } from "@/src/explainer/parse";
import type { ProblemFeedback } from "@/src/problems/feedback";
import { Prose } from "./Prose";

const LINE = {
  essential: { label: "Fix this", box: "border-bad" },
  actionable: { label: "Try this", box: "border-accent" },
  note: { label: "Worth knowing", box: "border-grid-major" },
} as const;

export function ApproachCard({ feedback: f, unchanged, terms }: { feedback: ProblemFeedback; unchanged: boolean; terms: Terms }) {
  const title = f.title ?? (unchanged ? "The design you started with" : "A design of your own");
  return (
    <section aria-labelledby="approach-title" className="rounded-[10px] border-[1.5px] border-ink bg-paper p-4 sm:p-6">
      <h2 id="approach-title" className="t-h3">Your approach: {title}</h2>
      <p className={`t-ui mt-1 font-semibold ${f.passed ? "text-good" : "text-bad"}`}>
        {f.passed ? "It meets every requirement." : "It does not meet every requirement yet."}
      </p>
      <div className="t-body mt-3 grid max-w-[68ch] gap-3">
        {f.tradeoffsMd && <Prose md={f.tradeoffsMd} terms={terms} />}
        {f.whyMd && <Prose md={f.whyMd} terms={terms} />}
        {f.match.kind === "other" && (
          <p>{unchanged ? "Nothing has changed yet. Find what is out of capacity in the run results, then change the design and run it again." : "This design matches none of the approaches we describe, so there is no written feedback. The run results above still apply."}</p>
        )}
      </div>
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
      {f.probes.length > 0 && (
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
      {f.notes.length > 0 && <ul className="t-caption mt-4">{f.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
    </section>
  );
}
