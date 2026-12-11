// Our own short markdown: paragraphs, "- " lists and **terms** that hover as in the lessons.
import type React from "react";
import { TermHover } from "@/src/explainer/TermHover";
import { segments, type Terms } from "@/src/explainer/parse";
import { linkTerms } from "./linkTerms";

// Punctuation straight after a term stays on the term's line: the trigger is a box, so a comma after
// it could otherwise wrap alone to the start of the next line.
const STUCK = /^[,.;:!?)\]’”]+/;
function Inline({ text, terms }: { text: string; terms: Terms }) {
  const segs = segments(text, terms);
  const out: React.ReactNode[] = [];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (s.kind === "text") {
      out.push(<span key={i}>{s.text}</span>);
      continue;
    }
    const next = segs[i + 1];
    const stuck = next?.kind === "text" ? STUCK.exec(next.text)?.[0] : undefined;
    if (!stuck) {
      out.push(<TermHover key={i} text={s.text} term={s.term} />);
      continue;
    }
    out.push(<span key={i} className="whitespace-nowrap"><TermHover text={s.text} term={s.term} />{stuck}</span>);
    segs[i + 1] = { kind: "text", text: next.text.slice(stuck.length) };
  }
  return out;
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
