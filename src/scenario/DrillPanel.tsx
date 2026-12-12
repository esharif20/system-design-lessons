"use client";
import type { GraphNode } from "@/src/contracts/graph";
import { TYPE_LABEL } from "./componentMeta";
import { DictateButton } from "./DictateButton";
import { NodeSettings } from "./Inspector";
import type { Hit } from "./work";

// Two parts that never mix: what the simulator runs (ComponentParams) and what the person argues
// (a note the grader reads, which changes no numbers).
export function DrillPanel({
  node, hit, note, onNote, onProfile, onParam, onBack,
}: {
  node: GraphNode; hit?: Hit; note: string; onNote: (t: string) => void;
  onProfile: (p: string) => void; onParam: (k: string, v: number | undefined) => void;
  onBack: () => void;
}) {
  return (
    <div className="space-y-5">
      <button type="button" onClick={onBack} className="text-sm text-[#004add] underline underline-offset-4">← Back to the whole design</button>
      <h2 className="font-[family-name:var(--font-display)] text-[1.625rem] font-normal leading-tight tracking-[-0.015em]">{TYPE_LABEL[node.type]} <span className="font-mono text-xs font-normal text-neutral-500">{node.id}</span></h2>
      <section aria-labelledby="sim-settings" className="border border-neutral-300 p-3">
        <h3 id="sim-settings" className="text-sm font-medium text-muted">The simulator runs these</h3>
        <div className="mt-3"><NodeSettings node={node} hit={hit} onProfile={onProfile} onParam={onParam} /></div>
      </section>
      <section aria-labelledby="reason-note" className="border border-dashed border-neutral-400 p-3">
        <h3 id="reason-note" className="text-sm font-medium text-muted">Your reasoning (read by the grader, changes no numbers)</h3>
        <textarea
          value={note}
          onChange={(e) => onNote(e.target.value.slice(0, 1000))}
          rows={6}
          aria-label={`Reasoning note for ${TYPE_LABEL[node.type]}`}
          placeholder="Why this component, why these settings, what would make you change them?"
          className="mt-2 w-full border border-neutral-300 bg-white p-2 text-sm"
        />
        <div className="flex items-center justify-between text-xs text-neutral-500">
          <span className="font-mono">{note.length}/1000</span>
          <DictateButton value={note} onChange={onNote} max={1000} label={`the ${TYPE_LABEL[node.type]} note`} />
        </div>
      </section>
    </div>
  );
}
