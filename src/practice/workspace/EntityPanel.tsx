"use client";
// The data-model board's inspector in the workspace: where an entity is kept and how each of its
// relationships is stored, as compact segmented choices with a one-line hint, never stacked radios
// or a native select. Same patches as the capstone's EntityInspector (src/scenario/ModelInspector.tsx).
import type { DataModelKind, Domain } from "@/src/contracts/scenario";
import { KIND_LABEL } from "@/src/scenario/ModelInspector";
import type { SdmEntityData } from "@/src/whiteboard/types";
import { Segmented } from "./Segmented";

type StorageChoice = NonNullable<SdmEntityData["storage"]>[string];

export const STORAGE_OPTIONS: { value: StorageChoice; label: string; hint: string }[] = [
  { value: "embedded", label: "Embedded", hint: "Kept inside each record, like a nested list." },
  { value: "reference", label: "Reference", hint: "An id that points at the other record." },
  { value: "copied", label: "Copied", hint: "A copy of its details in each record (denormalised)." },
];
const CARDINALITY: Record<Domain["relationships"][number]["cardinality"], string> = { one_to_many: "one-to-many", many_to_one: "many-to-one", many_to_many: "many-to-many" };
const KIND_SHORT: Record<DataModelKind, string> = { relational: "Relational", document: "Document", graph: "Graph" };

export function EntityPanel({ entityId, domain, card, stores, onPatch }: {
  entityId: string;
  domain: Domain;
  card: SdmEntityData;
  stores: { id: string; label: string }[];
  onPatch: (patch: Partial<Omit<SdmEntityData, "id">>) => void;
}) {
  const entity = domain.entities.find((e) => e.id === entityId);
  if (!entity) return null;
  const name = (id: string) => domain.entities.find((e) => e.id === id)?.label ?? id;
  const outgoing = domain.relationships.filter((r) => r.from === entityId);
  return (
    <div className="grid gap-5">
      <div>
        <p className="t-title">{entity.label}</p>
        <p className="t-caption">About <span className="num">{entity.count.toLocaleString("en-GB")}</span> records (an example size of ours)</p>
      </div>
      <div className="grid gap-1.5">
        <p className="t-label">Kept in</p>
        {stores.length ? (
          <Segmented label="Kept in" size="sm" describe={false} options={stores.map((s) => ({ value: s.id, label: s.label }))} value={card.store} onChange={(s) => onPatch({ store: s })} />
        ) : (
          <p className="t-caption text-bad">Add a database to the board first.</p>
        )}
      </div>
      {outgoing.length > 0 && (
        <div className="grid gap-4 border-t border-grid-major pt-4">
          {outgoing.map((r) => (
            <div key={r.id} className="grid gap-1.5">
              <p className="t-ui flex flex-wrap items-baseline justify-between gap-x-2">
                <span className="font-medium">{r.label ?? `${entity.label} to ${name(r.to)}`}</span>
                <span className="t-caption">{CARDINALITY[r.cardinality]}, about <span className="num">{r.per}</span> each</span>
              </p>
              <Segmented label={r.label ?? `${entity.label} to ${name(r.to)}`} size="sm" options={STORAGE_OPTIONS} value={card.storage?.[r.id]} onChange={(s) => onPatch({ storage: { [r.id]: s } })} />
            </div>
          ))}
        </div>
      )}
      {outgoing.length === 0 && <p className="t-caption">No relationships start here; the cards that point at {entity.label} choose how they are stored.</p>}
    </div>
  );
}

export function StorePanel({ label, kind, onKind }: { label: string; kind: DataModelKind; onKind: (k: DataModelKind) => void }) {
  return (
    <div className="grid gap-3">
      <p className="t-title">{label}</p>
      <div className="grid gap-1.5">
        <p className="t-label">Data model</p>
        <Segmented label="Data model" size="sm" options={(Object.keys(KIND_LABEL) as DataModelKind[]).map((k) => ({ value: k, label: KIND_SHORT[k], hint: KIND_LABEL[k] }))} value={kind} onChange={onKind} />
      </div>
    </div>
  );
}
