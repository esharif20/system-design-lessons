"use client";
import { profileName } from "./componentMeta";
import { Listbox } from "@/src/ui/Listbox";
import { PROTOCOLS, type ComponentType } from "@/src/contracts/components";
import type { GraphEdge, GraphNode } from "@/src/contracts/graph";
import { CACHE_ASIDE_OFF, editableFields, PARAM_FIELDS, profilesFor } from "./board";
import { ComponentIcon, TYPE_LABEL } from "./componentMeta";
import { ParamControl } from "./ParamControl";
import type { Hit } from "./work";
import { HitRate } from "./HitRate";
import { ProfileCard } from "@/src/workings/ProfileCard";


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

export function NodeInspector({ node, hit, util, onProfile, onParam, onDrill }: { hit?: Hit; node: GraphNode; util?: number; onProfile: (p: string) => void; onParam: (k: string, v: number | undefined) => void; onDrill: () => void }) {
  return (
    <div>
      <Header type={node.type} title={TYPE_LABEL[node.type]} sub={node.id} />
      {util !== undefined && <p className="mt-2 font-mono text-xs text-neutral-600">Utilisation {Math.round(util * 100)}% at the busiest test case</p>}
      <div className="mt-4"><NodeSettings node={node} hit={hit} onProfile={onProfile} onParam={onParam} /></div>
      <ProfileCard node={node} />
      <button type="button" onClick={onDrill} className="mt-5 w-full border border-[#004add] px-3 py-2 text-sm text-[#004add]">Zoom in and add a note</button>
    </div>
  );
}

export function EdgeInspector({
  edge, fromLabel, toLabel, inferred, onPatch,
}: {
  edge: GraphEdge; fromLabel: string; toLabel: string;
  inferred?: { on: boolean };
  onPatch: (patch: Record<string, unknown>) => void;
}) {
  return (
    <div data-board-keys className="space-y-4">
      <div>
        <p className="text-[13px] font-semibold text-neutral-600">Arrow</p>
        <p className="text-sm font-medium">{fromLabel} → {toLabel}</p>
      </div>
      <div className="block text-sm">
        <span className="mb-1 block">Protocol</span>
        <Listbox label="Protocol" value={edge.protocol} onChange={(p) => onPatch({ protocol: p })} options={PROTOCOLS.map((p) => ({ value: p, label: p }))} />
      </div>
      <ParamControl field={{ key: "fanout", label: "Parallel calls per request", min: 1, max: 100, step: 1 }} value={edge.fanout} onChange={(v) => onPatch({ fanout: v ?? 1 })} />
      <ParamControl field={{ key: "order", label: "Order group (same number = in parallel)", min: 0, max: 8, step: 1 }} value={edge.order} onChange={(v) => onPatch({ order: v ?? 0 })} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={edge.async} onChange={(e) => onPatch({ async: e.target.checked })} />
        Fire and forget (async)
      </label>
      <label className="block text-sm">
        <span className="mb-1 block">Operations that take this arrow</span>
        <input className="min-h-10 w-full rounded-lg border border-grid-major bg-paper px-3 text-sm" placeholder="all (or e.g. read, write)" defaultValue={edge.ops?.join(", ") ?? ""} onBlur={(e) => {
          const ops = e.target.value.split(",").map((s) => s.trim()).filter(Boolean);
          onPatch({ ops: ops.length ? ops : undefined });
        }} />
      </label>
      {inferred && (
        <label className="flex items-start gap-2 border border-[#004add]/40 bg-[#004add]/5 p-2 text-sm">
          <input type="checkbox" className="mt-1" checked={inferred.on} onChange={(e) => onPatch({ [CACHE_ASIDE_OFF]: e.target.checked ? undefined : true })} />
          <span>
            <span className="block font-medium">Read through the cache first</span>
            <span className="text-neutral-700">Inferred: this call only runs when the cache misses. Untick to call it every time.</span>
          </span>
        </label>
      )}
    </div>
  );
}

function Header({ type, title, sub }: { type: ComponentType; title: string; sub: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[#004add]"><ComponentIcon type={type} size={24} /></span>
      <div>
        <p className="font-medium leading-tight">{title}</p>
        <p className="font-mono text-[11px] text-neutral-500">{sub}</p>
      </div>
    </div>
  );
}
