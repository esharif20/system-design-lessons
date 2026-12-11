import { VariantBar } from "./VariantBar";
import { RevisitPills } from "./RevisitPills";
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

export function BriefPanel({ scenario }: { scenario: ScenarioView }) {
  return (
    <div>
      <p className="text-sm font-medium text-muted">
        {scenario.kind === "classic" ? "Classic scenario" : "AI-native scenario"} · <span className="num">{scenario.timeLimitMin}</span> minutes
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
      <RevisitPills links={scenario.revisit} />
    </div>
  );
}
