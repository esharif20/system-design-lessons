// GH-87: the five interview signals in Review, each met or not yet with its evidence.
import type { GradeResponse } from "@/src/contracts";
import { reviewSignals, type SignalStatus } from "./signals";

const SAID: Record<SignalStatus, string> = { met: "Met", not_yet: "Not yet", unchecked: "Not checked" };
const TONE: Record<SignalStatus, string> = { met: "border-good/40 text-good", not_yet: "border-bad/40 text-bad", unchecked: "border-grid-major text-muted" };

export function SignalsPanel({ grade }: { grade: GradeResponse }) {
  return (
    <section aria-labelledby="signals-h">
      <h2 id="signals-h" className="font-[family-name:var(--font-display)] text-[1.625rem] font-normal leading-tight tracking-[-0.015em]">Interview signals</h2>
      <p className="t-caption mt-1">What an interviewer looks for, and the evidence from this attempt: signals to work on, not a verdict.</p>
      <ul className="mt-3 grid gap-3">
        {reviewSignals(grade).map((s) => (
          <li key={s.id} data-status={s.status} className="grid gap-1 border-t border-grid-major pt-3">
            <p className="flex items-baseline justify-between gap-3">
              <span className="t-ui font-medium">{s.label}</span>
              <span className={`t-caption shrink-0 rounded-full border px-2 py-0.5 font-medium ${TONE[s.status]}`}>{SAID[s.status]}</span>
            </p>
            <ul className="t-caption grid gap-0.5">{s.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
