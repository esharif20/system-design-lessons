"use client";
// The results drawer, opened under the board by a run: the verdict, one next action and the busiest
// part in a strip that stays in view, then the full feedback (approach, probes, notes) below it.
import { useState, type ReactNode } from "react";
import { useDesktop } from "./Workspace";
import type { Terms } from "@/src/explainer/parse";
import type { ProblemFeedback } from "@/src/problems/feedback";
import type { ModelFeedback } from "@/src/problems/model";
import { leadFor } from "@/src/scenario/RunResults";
import { Prose } from "../Prose";

export type Next = { md: string; tone: "fix" | "try" | "done" };

// The one thing to do next, in order: a request that reaches nothing, the approach's "fix this" line,
// its "try this" line, a failing count, the part that is out of capacity, and once it passes, the
// approaches.
export function nextAction(f: ProblemFeedback | ModelFeedback, labelOf: (id: string) => string = (id) => id): Next {
  if (f.passed) return { md: "It meets every requirement. Open Approaches to see how it compares with the others.", tone: "done" };
  if ("results" in f) {
    const lead = f.results[0] && leadFor(f.results[0].warnings, labelOf);
    if (lead) return { md: lead.step ? `${lead.why} ${lead.step}` : lead.why, tone: "fix" };
  }
  const essential = f.lines.find((l) => l.type === "essential");
  if (essential) return { md: essential.md, tone: "fix" };
  const actionable = f.lines.find((l) => l.type === "actionable");
  if (actionable) return { md: actionable.md, tone: "try" };
  if ("checks" in f) {
    if (f.gaps.length) return { md: f.gaps[0], tone: "fix" };
    const c = f.checks.find((x) => !x.pass);
    if (c) return { md: `${c.label} is over its limit. Change how that relationship is kept and check again.`, tone: "try" };
  }
  const top = "results" in f ? f.results[0]?.nodes.find((n) => n.bottleneck) : undefined;
  if (top && top.utilisation >= 0.9) return { md: `${labelOf(top.id)} is at ${Math.round(top.utilisation * 100)}% of its capacity, so requests queue there. Give it the capacity it lacks, or take load off it, and run again.`, tone: "try" };
  return { md: "Find the busiest part in the results, give it the capacity it lacks, and run again.", tone: "try" };
}

// GH-87: the one follow-up an interviewer would ask about this run, from a template, so it holds no
// per-problem content and grades nothing. The failed requirement, else the busiest part, else growth.
export function interviewerAsks(f: ProblemFeedback | ModelFeedback, labelOf: (id: string) => string = (id) => id): string {
  if ("checks" in f) {
    const c = f.checks.find((x) => !x.pass);
    if (c) return `“${c.label}” is over its limit in your model. Which relationship causes it, and what would the fix cost elsewhere?`;
    return "Which operation would you make cheaper next, and which one would pay for it?";
  }
  for (const r of f.results) {
    const miss = r.invariants.find((i) => !i.pass);
    if (miss) return `Your design misses “${miss.label}”. Which part causes that, and what is the smallest change that fixes it?`;
  }
  const top = f.results[0]?.nodes.find((n) => n.bottleneck);
  if (top && top.utilisation >= 0.5) return `${labelOf(top.id)} is your busiest part at ${Math.round(top.utilisation * 100)}%. What do you change first when the load doubles, and what does that cost?`;
  return "If the load doubled tomorrow, which part would reach its limit first, and how would you see it coming?";
}

const NEXT_LABEL: Record<Next["tone"], string> = { fix: "Fix this next", try: "Try this next", done: "Next" };

export function ResultsDrawer({ passed, title, next, bottleneck, terms, children, aside, asks }: {
  passed: boolean;
  asks?: string; // the interviewer's follow-up, from interviewerAsks
  title: string; // "A cache in front of the database", or "A design of your own"
  next: Next;
  bottleneck?: string | null; // "Database at 140%"
  terms: Terms;
  children?: ReactNode; // the full feedback, under the strip
  aside?: ReactNode; // beside the strip on desktops: the missed-guess prompt
}) {
  // Folded on desktops, so the board stays in view; open on a phone's Result tab, which has the room.
  const desktop = useDesktop();
  const [chosen, setOpen] = useState<boolean | null>(null);
  const open = chosen ?? !desktop;
  return (
    <section aria-label="Results" className="flex min-h-0 flex-1 flex-col border-t-2 border-ink bg-paper transition-[opacity,translate] duration-200 ease-(--ease-out) starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none">
      <div className="flex shrink-0 flex-wrap items-start gap-x-6 gap-y-2 px-5 py-3">
        <div className="grid min-w-0 flex-1 gap-1">
          <p className="flex flex-wrap items-baseline gap-x-3">
            <span className={`t-ui font-semibold ${passed ? "text-good" : "text-bad"}`}><span aria-hidden>{passed ? "✓ " : "✗ "}</span>{passed ? "Passes" : "Does not pass yet"}</span>
            <span className="t-ui text-ink">{title}</span>
            {bottleneck && <span className="t-caption">Busiest: <span className="text-ink">{bottleneck}</span>, marked on the board</span>}
          </p>
          <div className={`t-ui grid gap-0.5 ${next.tone === "fix" ? "text-[#7c2d12]" : "text-ink"}`} role="group" aria-label={NEXT_LABEL[next.tone]}>
            <strong className="t-label">{NEXT_LABEL[next.tone]}</strong>
            <div className="max-w-[72ch]"><Prose md={next.md} terms={terms} /></div>
          </div>
          {asks && <p className="t-caption max-w-[72ch]"><span className="font-medium text-ink">An interviewer would ask:</span> {asks}</p>}
        </div>
        {children && (
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-9 shrink-0 rounded-md border border-grid-major px-3 text-sm font-medium text-ink transition-colors duration-150 hover:border-ink pointer-coarse:min-h-11 motion-reduce:transition-none">
            {open ? "Less" : "Details"}
          </button>
        )}
      </div>
      {aside && <div className="shrink-0 border-t border-grid-major px-5 py-3">{aside}</div>}
      {children && open && <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-grid-major px-5 py-4">{children}</div>}
    </section>
  );
}
