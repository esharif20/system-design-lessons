import { VariantBar } from "./VariantBar";
import { RevisitPills } from "./RevisitPills";
import { sliceHref } from "@/src/slices/route";
import type { ScenarioView } from "./view";

// Minimal markdown for the brief: paragraphs, "- " lists, **bold**. Briefs are our own content.
function inline(t: string) {
  return t.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : p));
}
export function Markdown({ md }: { md: string }) {
  return (
    <>
      {md.split(/\n{2,}/).map((block, i) => {
        const lines = block.split("\n");
        if (lines.every((l) => l.startsWith("- "))) {
          return (
            <ul key={i} className="my-3 list-disc pl-5">
              {lines.map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}
            </ul>
          );
        }
        if (lines.every((l) => /^\d+\. /.test(l))) {
          return (
            <ol key={i} className="my-3 list-decimal pl-5">
              {lines.map((l, j) => <li key={j}>{inline(l.replace(/^\d+\. /, ""))}</li>)}
            </ol>
          );
        }
        return <p key={i} className="my-3">{inline(block)}</p>;
      })}
    </>
  );
}

export const LEVEL_LABEL = { mid: "Mid-level", senior: "Senior", staff: "Staff" } as const;
const HELP_LABEL = { on: "Hints are offered when you stall.", request: "Hints only when you ask.", off: "No hints at this level." } as const;

// GH-93: a slice says its scope at this level, and the fraction of real scale its run uses.
function SliceNotes({ scenario }: { scenario: ScenarioView }) {
  const lv = scenario.level && scenario.levels?.[scenario.level];
  if (!lv && !scenario.simScale) return null;
  return (
    <section aria-label="This round" className="mt-4 grid max-w-[34rem] gap-3 text-[0.9375rem] leading-relaxed">
      {lv && (
        <div className="border-s-2 border-accent ps-4">
          <h2 className="t-label">In scope</h2>
          <Markdown md={lv.scopeMd} />
          <p className="t-caption">{HELP_LABEL[lv.help]}</p>
          {scenario.product && scenario.slice && scenario.level && (
            <p className="t-caption mt-1">Rather work open book? <a className="font-medium text-accent underline-offset-4 hover:underline" href={sliceHref(scenario.product.id, scenario.slice.id, { level: scenario.level, seed: scenario.variant?.seed, mode: "build" })}>Build mode</a> pins every fact beside the board.</p>
          )}
        </div>
      )}
      {scenario.simScale && (
        <div className="border-s-2 border-grid-major ps-4">
          <h2 className="t-label">The run</h2>
          <Markdown md={scenario.simScale.noteMd} />
        </div>
      )}
    </section>
  );
}

export function BriefPanel({ scenario }: { scenario: ScenarioView }) {
  return (
    <div>
      <p className="text-sm font-medium text-muted">
        {scenario.level && scenario.product ? `${scenario.product.title} · ${LEVEL_LABEL[scenario.level]} round` : scenario.kind === "classic" ? "Classic scenario" : "AI-native scenario"} · <span className="num">{scenario.timeLimitMin}</span> minutes
      </p>
      <h1 className="t-h1 mt-2 text-balance">{scenario.title}</h1>
      <VariantBar variant={scenario.variant} className="mt-3" />
      <div data-brief-body className="mt-3 max-w-[34rem] text-[1.0625rem] leading-relaxed"><Markdown md={scenario.briefMd} /></div>
      {/* GH-87: what the interviewer hands over up front; everything else is asked for in Clarify. */}
      {scenario.contextMd && (
        <section aria-labelledby="brief-context" className="mt-4 max-w-[34rem] border-s-2 border-grid-major ps-4 text-[0.9375rem] leading-relaxed">
          <h2 id="brief-context" className="t-label">Given</h2>
          <Markdown md={scenario.contextMd} />
          <p className="t-caption">Anything else that matters: ask in Clarify, or state an assumption.</p>
        </section>
      )}
      <SliceNotes scenario={scenario} />
      <RevisitPills links={scenario.revisit} />
    </div>
  );
}
