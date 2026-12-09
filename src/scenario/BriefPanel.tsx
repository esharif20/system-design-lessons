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
      <h1 className="mt-2 text-balance font-[family-name:var(--font-display)] text-[2.25rem] font-normal leading-[1.06] tracking-[-0.02em] lg:text-[2.625rem]">{scenario.title}</h1>
      <div className="mt-3 max-w-[34rem] text-[17px] leading-relaxed"><Markdown md={scenario.briefMd} /></div>
    </div>
  );
}
