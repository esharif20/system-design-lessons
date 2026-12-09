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

export function BriefPanel({ scenario, onNext }: { scenario: ScenarioView; onNext: () => void }) {
  return (
    <div>
      <p className="font-mono text-xs uppercase tracking-wide text-neutral-500">
        {scenario.kind === "classic" ? "Classic" : "AI-native"} · {scenario.timeLimitMin} min
      </p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight">{scenario.title}</h1>
      <div className="mt-4 leading-relaxed"><Markdown md={scenario.briefMd} /></div>
      <button type="button" onClick={onNext} className="mt-4 bg-[#004add] px-4 py-2 text-white">Start the clock</button>
    </div>
  );
}
