"use client";
// The workspace's component inspector: the profile as a segmented choice and each simulator setting
// as a stepper (minus, the value, plus), which works the same with a thumb on a phone's bottom sheet
// as with a mouse. Same patches as the capstone inspector (src/scenario/Inspector.tsx).
import { useId } from "react";
import type { GraphNode } from "@/src/contracts/graph";
import { editableFields, PARAM_FIELDS, profilesFor, type ParamField } from "@/src/scenario/board";
import { TYPE_LABEL } from "@/src/scenario/componentMeta";
import type { Hit } from "@/src/scenario/work";
import { HitRate } from "@/src/scenario/HitRate";
import { Segmented } from "./Segmented";
import { BoxRunNotes } from "@/src/scenario/explain/RunNotes";

export { profileName } from "@/src/scenario/componentMeta";
import { profileName } from "@/src/scenario/componentMeta";

const round = (v: number, f: ParamField) => (f.step < 1 ? Math.round(v * 100) / 100 : Math.round(v));
const clamp = (v: number, f: ParamField) => Math.min(f.max, Math.max(f.min, round(v, f)));

export function Stepper({ field, value, onChange }: { field: ParamField; value: number | undefined; onChange: (v: number | undefined) => void }) {
  const id = useId();
  const v = value ?? field.min;
  const btn = "inline-flex size-9 shrink-0 items-center justify-center text-lg leading-none text-ink transition-colors duration-150 hover:bg-[#f3f5f9] disabled:text-faint disabled:hover:bg-transparent pointer-coarse:size-11 motion-reduce:transition-none";
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="t-ui min-w-0 flex-1">
        {field.label}
        {value === undefined && <span className="t-caption block">Catalogue default</span>}
      </label>
      <div className="flex shrink-0 items-center rounded-lg border border-grid-major bg-paper">
        <button type="button" aria-label={`Less ${field.label.toLowerCase()}`} disabled={value !== undefined && v <= field.min} onClick={() => onChange(clamp(v - field.step, field))} className={`${btn} rounded-s-lg`}>−</button>
        <input
          id={id}
          inputMode="decimal"
          value={value === undefined ? "" : String(value)}
          placeholder="default"
          onChange={(e) => {
            const raw = e.target.value.trim();
            if (raw === "") return onChange(undefined);
            const n = Number(raw);
            if (Number.isFinite(n)) onChange(clamp(n, field));
          }}
          className="num h-9 w-16 border-x border-grid-major bg-transparent text-center text-base placeholder:text-faint focus-visible:outline-2 focus-visible:outline-accent sm:text-sm pointer-coarse:h-11"
        />
        <button type="button" aria-label={`More ${field.label.toLowerCase()}`} disabled={v >= field.max} onClick={() => onChange(clamp(value === undefined ? field.min + field.step : v + field.step, field))} className={`${btn} rounded-e-lg`}>+</button>
      </div>
      {field.unit && <span className="t-caption -ms-1 w-8">{field.unit}</span>}
    </div>
  );
}

export function NodePanel({ node, hit, label, util, onProfile, onParam }: { hit?: Hit; node: GraphNode; label: string; util?: number; onProfile: (p: string) => void; onParam: (k: string, v: number | undefined) => void }) {
  const profiles = profilesFor(node.type);
  const fields = editableFields(node);
  return (
    <div className="grid gap-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="t-title min-w-0 truncate">{label}</p>
        {util !== undefined && <p className={`num shrink-0 text-sm ${util >= 1 ? "text-bad" : util >= 0.8 ? "text-gold" : "text-muted"}`}>{Math.round(util * 100)}% busy</p>}
      </div>
      {label !== TYPE_LABEL[node.type] && <p className="t-caption -mt-3">{TYPE_LABEL[node.type]}</p>}
      {profiles.length > 1 && <Segmented label="Profile" size="sm" describe={false} options={profiles.map((p) => ({ value: p, label: profileName(p) }))} value={node.profile} onChange={onProfile} />}
      {PARAM_FIELDS[node.type].length > 0 ? (
        <div className="grid gap-3">{fields.map((f) => <Stepper key={f.key} field={f} value={node.params[f.key]} onChange={(v) => onParam(f.key, v)} />)}</div>
      ) : (
        <p className="t-caption">Nothing to tune here: the client is the source of the load.</p>
      )}
      <HitRate node={node} hit={hit} />
      <BoxRunNotes node={node} />
    </div>
  );
}
