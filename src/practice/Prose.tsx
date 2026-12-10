// Our own short markdown: paragraphs, "- " lists and **terms** that hover as in the lessons.
import { TermHover } from "@/src/explainer/TermHover";
import { segments, type Terms } from "@/src/explainer/parse";
import { linkTerms } from "./linkTerms";

function Inline({ text, terms }: { text: string; terms: Terms }) {
  return segments(text, terms).map((s, i) => (s.kind === "text" ? <span key={i}>{s.text}</span> : <TermHover key={i} text={s.text} term={s.term} />));
}

export function Prose({ md, terms }: { md: string; terms: Terms }) {
  const blocks = linkTerms(md, terms).split(/\n{2,}/);
  return (
    <div className="grid gap-3">
      {blocks.map((b, i) => {
        const lines = b.split("\n");
        return lines.every((l) => l.startsWith("- ")) ? (
          <ul key={i} className="list-disc ps-5">{lines.map((l, j) => <li key={j}><Inline text={l.slice(2)} terms={terms} /></li>)}</ul>
        ) : (
          <p key={i}><Inline text={b} terms={terms} /></p>
        );
      })}
    </div>
  );
}
