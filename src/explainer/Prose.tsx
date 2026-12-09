import type { Terms } from "./parse";
import { TermHover } from "./TermHover";
import type { Block } from "./parse";
import { citation, segments } from "./parse";

export function Prose({ blocks, terms, stepOf, onStep }: { blocks: Block[]; terms: Terms; stepOf: (diagramId: string) => number; onStep: (i: number) => void }) {
  return (
    <div className="space-y-4">
      {blocks.map((b, i) =>
        b.type === "p" ? (
          <p key={i}>
            {segments(b.text, terms).map((s, j) => (s.kind === "text" ? <span key={j}>{s.text}</span> : <TermHover key={j} text={s.text} term={s.term} />))}
          </p>
        ) : (
          <button key={i} type="button" onClick={() => onStep(stepOf(b.id))} className="num border border-grid-major px-2 py-1 text-xs text-accent hover:border-accent">
            Show the diagram: step {stepOf(b.id) + 1}
          </button>
        ),
      )}
    </div>
  );
}
