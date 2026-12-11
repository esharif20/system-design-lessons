"use client";
// The workspace's component inspector: the profile as a segmented choice and each simulator setting
// as a stepper (minus, the value, plus), which works the same with a thumb on a phone's bottom sheet
// as with a mouse. Same patches as the capstone inspector (src/scenario/Inspector.tsx).
import { useId } from "react";
import type { GraphNode } from "@/src/contracts/graph";
import { PARAM_FIELDS, profilesFor, type ParamField } from "@/src/scenario/board";
import { TYPE_LABEL } from "@/src/scenario/componentMeta";
import { Segmented } from "./Segmented";

const NAMES: Record<string, string> = { aws_alb: "AWS ALB", aws_api_gateway: "API Gateway", claude_haiku: "Haiku", claude_sonnet: "Sonnet", gemini_flash_lite: "Flash Lite", redis_token_bucket: "Redis", s3: "S3", gcs: "GCS", mysql: "MySQL", postgres: "Postgres", postgresql: "PostgreSQL", dynamodb: "DynamoDB", mongodb: "MongoDB" };
export const profileName = (p: string) => NAMES[p] ?? p.charAt(0).toUpperCase() + p.slice(1).replaceAll("_", " ");

// A share moves in fives; everything else by its field's step.
const stepOf = (f: ParamField) => (f.key === "hitRate" ? 0.05 : f.step);
const round = (v: number, f: ParamField) => (f.step < 1 ? Math.round(v * 100) / 100 : Math.round(v));
const clamp = (v: number, f: ParamField) => Math.min(f.max, Math.max(f.min, round(v, f)));
const shown = (v: number, f: ParamField) => (f.key === "hitRate" ? `${Math.round(v * 100)}%` : String(v));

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
        <button type="button" aria-label={`Less ${field.label.toLowerCase()}`} disabled={value !== undefined && v <= field.min} onClick={() => onChange(clamp(v - stepOf(field), field))} className={`${btn} rounded-s-lg`}>−</button>
        <input
          id={id}
          inputMode="decimal"
          value={value === undefined ? "" : shown(value, field)}
          placeholder="default"
          onChange={(e) => {
            const raw = e.target.value.replace("%", "").trim();
            if (raw === "") return onChange(undefined);
            const n = Number(raw);
            if (Number.isFinite(n)) onChange(clamp(field.key === "hitRate" && n > 1 ? n / 100 : n, field));
          }}
          className="num h-9 w-16 border-x border-grid-major bg-transparent text-center text-base placeholder:text-faint focus-visible:outline-2 focus-visible:outline-accent sm:text-sm pointer-coarse:h-11"
        />
        <button type="button" aria-label={`More ${field.label.toLowerCase()}`} disabled={v >= field.max} onClick={() => onChange(clamp(value === undefined ? field.min + (field.key === "hitRate" ? 0.5 : stepOf(field)) : v + stepOf(field), field))} className={`${btn} rounded-e-lg`}>+</button>
      </div>
      {field.unit && <span className="t-caption -ms-1 w-8">{field.unit}</span>}
    </div>
  );
}

export function NodePanel({ node, label, util, onProfile, onParam }: { node: GraphNode; label: string; util?: number; onProfile: (p: string) => void; onParam: (k: string, v: number | undefined) => void }) {
  const profiles = profilesFor(node.type);
  const fields = PARAM_FIELDS[node.type];
  return (
    <div className="grid gap-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="t-title min-w-0 truncate">{label}</p>
        {util !== undefined && <p className={`num shrink-0 text-sm ${util >= 1 ? "text-bad" : util >= 0.8 ? "text-gold" : "text-muted"}`}>{Math.round(util * 100)}% busy</p>}
      </div>
      {label !== TYPE_LABEL[node.type] && <p className="t-caption -mt-3">{TYPE_LABEL[node.type]}</p>}
      {profiles.length > 1 && <Segmented label="Profile" size="sm" describe={false} options={profiles.map((p) => ({ value: p, label: profileName(p) }))} value={node.profile} onChange={onProfile} />}
      {fields.length > 0 ? (
        <div className="grid gap-3">{fields.map((f) => <Stepper key={f.key} field={f} value={node.params[f.key]} onChange={(v) => onParam(f.key, v)} />)}</div>
      ) : (
        <p className="t-caption">Nothing to tune here: the client is the source of the load.</p>
      )}
    </div>
  );
}
