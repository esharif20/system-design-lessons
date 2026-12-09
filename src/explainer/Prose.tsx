import type { Terms } from "./parse";
import type { Block } from "./parse";
import { citation, segments } from "./parse";

// A book term in the prose: underlined, with our own definition and the page on hover or focus.
export function TermHover({ text, term }: { text: string; term: Terms[number] | null }) {
  if (!term) return <strong>{text}</strong>;
  return (
    <span className="group relative inline-block">
      <button type="button" className="cursor-help border-b border-dashed border-accent font-semibold text-ink" aria-describedby={undefined}>
        {text}
      </button>
      <span role="tooltip" className="pointer-events-none invisible absolute left-0 top-full z-20 mt-1 w-64 border border-ink bg-paper p-3 text-left text-sm font-normal opacity-0 transition-opacity duration-150 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
        <span className="block">{term.definitionMd}</span>
        <span className="num mt-2 block text-xs text-muted">{citation(term.ref)}</span>
      </span>
    </span>
  );
}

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
