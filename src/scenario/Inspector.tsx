"use client";
import { useId, type ReactNode } from "react";
import { profileName } from "./componentMeta";
import { Listbox } from "@/src/ui/Listbox";
import { PROTOCOLS, type ComponentType } from "@/src/contracts/components";
import type { GraphEdge, GraphNode } from "@/src/contracts/graph";
import { CACHE_ASIDE_OFF, editableFields, PARAM_FIELDS, profilesFor } from "./board";
import { ComponentIcon, TYPE_LABEL } from "./componentMeta";
import { ParamControl } from "./ParamControl";
import type { Hit } from "./work";
import { HitRate } from "./HitRate";
import { ArrowRunNotes, BoxRunNotes } from "./explain/RunNotes";
import { PROTOCOL_NAME } from "./explain/words";


export function NodeSettings({ node, hit, onProfile, onParam }: { hit?: Hit; node: GraphNode; onProfile: (p: string) => void; onParam: (k: string, v: number | undefined) => void }) {
  return (
    <div data-board-keys className="space-y-4">
      <div className="block text-sm">
        <span className="mb-1 block">Profile</span>
        <Listbox label="Profile" value={node.profile} onChange={onProfile} options={profilesFor(node.type).map((p) => ({ value: p, label: profileName(p) }))} />
      </div>
      {editableFields(node).map((f) => (
        <ParamControl key={f.key} field={f} value={node.params[f.key]} onChange={(v) => onParam(f.key, v)} />
      ))}
      <HitRate node={node} hit={hit} />
      {PARAM_FIELDS[node.type].length === 0 && <p className="text-sm text-neutral-600">Nothing to tune here: the client is the source of the load.</p>}
    </div>
  );
}

// `label`: the box's name on the board.
export function NodeInspector({ node, label, hit, util, onProfile, onParam, onDrill }: { hit?: Hit; node: GraphNode; label?: string; util?: number; onProfile: (p: string) => void; onParam: (k: string, v: number | undefined) => void; onDrill: () => void }) {
  return (
    <div>
      <Header type={node.type} title={label ?? TYPE_LABEL[node.type]} sub={label && label !== TYPE_LABEL[node.type] ? TYPE_LABEL[node.type] : undefined} />
      {util !== undefined && <p className="t-caption mt-2"><span className="num">{Math.round(util * 100)}%</span> busy in the hardest test case</p>}
      <div className="mt-4"><NodeSettings node={node} hit={hit} onProfile={onProfile} onParam={onParam} /></div>
      <BoxRunNotes node={node} />
      <button type="button" onClick={onDrill} className="mt-5 min-h-11 w-full rounded-lg border border-accent bg-paper px-3 text-sm font-semibold text-accent transition-colors hover:bg-accent hover:text-paper">Zoom in and add a note</button>
    </div>
  );
}

// What each setting of an arrow does, in a line.
function Told({ children, text }: { children: ReactNode; text: string }) {
  return <div>{children}<p className="mt-1 text-[0.8125rem] leading-snug text-neutral-600">{text}</p></div>;
}

// `brief` (the tour, GH-121): only whether the caller waits, with the rest under "More settings".
export function EdgeInspector({
  edge, fromLabel, toLabel, fromType, toType, inferred, brief = false, onPatch,
}: {
  edge: GraphEdge; fromLabel: string; toLabel: string;
  fromType?: ComponentType; toType?: ComponentType; // what stands at each end, so the notes can say whether a queue holds the work
  inferred?: { on: boolean };
  brief?: boolean;
  onPatch: (patch: Record<string, unknown>) => void;
}) {
  const name = useId();
  const more = (
    <div className="space-y-4">
      <Told text="How the two boxes talk. gRPC messages are smaller and quicker to read than JSON.">
        <div className="block text-sm">
          <span className="mb-1 block">Protocol</span>
          <Listbox label="Protocol" value={edge.protocol} onChange={(p) => onPatch({ protocol: p })} options={PROTOCOLS.map((p) => ({ value: p, label: PROTOCOL_NAME[p] }))} />
        </div>
      </Told>
      <Told text="How many calls one request makes along this arrow, all at the same time.">
        <ParamControl field={{ key: "fanout", label: "Calls per request", min: 1, max: 100, step: 1 }} value={edge.fanout} onChange={(v) => onPatch({ fanout: v ?? 1 })} />
      </Told>
      <Told text="When this call is made. Lower numbers go first, and arrows with the same number go together.">
        <ParamControl field={{ key: "order", label: "Turn", min: 0, max: 8, step: 1 }} value={edge.order} onChange={(v) => onPatch({ order: v ?? 0 })} />
      </Told>
      <Told text="Names of the requests that go this way, with commas between them. Leave it empty for all of them.">
        <label className="block text-sm">
          <span className="mb-1 block">Requests that take this arrow</span>
          <input className="min-h-10 w-full rounded-lg border border-grid-major bg-paper px-3 text-sm" placeholder="all (or e.g. read, write)" defaultValue={edge.ops?.join(", ") ?? ""} onBlur={(e) => {
            const ops = e.target.value.split(",").map((s) => s.trim()).filter(Boolean);
            onPatch({ ops: ops.length ? ops : undefined });
          }} />
        </label>
      </Told>
      {inferred && (
        <label className="flex items-start gap-2 rounded-lg border border-grid-major bg-accent-tint p-2.5 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-accent" checked={inferred.on} onChange={(e) => onPatch({ [CACHE_ASIDE_OFF]: e.target.checked ? undefined : true })} />
          <span>
            <span className="block font-medium">Read through the cache first</span>
            <span className="text-neutral-700">Inferred: this call only runs when the cache misses. Untick to call it every time.</span>
          </span>
        </label>
      )}
    </div>
  );
  return (
    <div data-board-keys className="space-y-4">
      <div>
        <p className="font-semibold leading-tight">{fromLabel} → {toLabel}</p>
        <p className="text-[0.8125rem] text-neutral-600">Arrow</p>
      </div>
      <fieldset className="grid gap-2 text-sm">
        <legend className="mb-1">What {fromLabel} does after it calls</legend>
        {([[false, "Waits for the reply", "The request is held until the answer comes back."], [true, "Sends and moves on", "The request carries on at once, without an answer."]] as const).map(([async, label, text]) => (
          <label key={label} className={`flex min-h-11 cursor-pointer items-start gap-2 rounded-lg border p-2.5 transition-colors focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-accent ${edge.async === async ? "border-accent bg-accent-tint" : "border-grid-major hover:border-muted"}`}>
            <input type="radio" name={name} className="mt-0.5 size-4 shrink-0 accent-accent" checked={edge.async === async} onChange={() => onPatch({ async })} />
            <span><span className="block font-medium">{label}</span><span className="text-neutral-700">{text}</span></span>
          </label>
        ))}
      </fieldset>
      {brief ? (
        <details className="border-t border-grid-major pt-2">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-accent">More settings</summary>
          <div className="pt-2">{more}</div>
        </details>
      ) : more}
      <ArrowRunNotes key={edge.id} edge={edge} from={fromType && { type: fromType, label: fromLabel }} to={toType && { type: toType, label: toLabel }} open={!brief} />
    </div>
  );
}

function Header({ type, title, sub }: { type: ComponentType; title: string; sub?: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-accent"><ComponentIcon type={type} size={24} /></span>
      <div>
        <p className="font-semibold leading-tight">{title}</p>
        {sub && <p className="text-[0.8125rem] text-neutral-600">{sub}</p>}
      </div>
    </div>
  );
}
