"use client";
// Inspectors for a data-model board (ADR 0009). EntityInspector: which database keeps an entity and
// how each of its relationships is stored. StoreKind: a database's kind, shown with its settings.
// The board (Whiteboard.tsx) renders these for a scenario graded by model and applies the patches
// with patchEntity and patchStoreKind from ./board.
import type { DataModelKind, Domain } from "@/src/contracts/scenario";
import type { SdmEntityData } from "@/src/whiteboard/types";

const sel = "w-full border border-neutral-300 bg-white px-2 py-1.5 text-sm";
type StorageChoice = NonNullable<SdmEntityData["storage"]>[string];

export const KIND_LABEL: Record<DataModelKind, string> = { relational: "Relational (tables)", document: "Document", graph: "Graph" };
// One line on what each choice means, in the chapter's terms.
export const STORAGE_HELP: Record<StorageChoice, string> = {
  embedded: "Kept inside each record, like a nested list in a document.",
  reference: "An id that points at the other record: a foreign key, a document reference or a graph edge.",
  copied: "A copy of the other record's name or details, kept in each record (denormalised).",
};
const CARDINALITY: Record<Domain["relationships"][number]["cardinality"], string> = {
  one_to_many: "one-to-many",
  many_to_one: "many-to-one",
  many_to_many: "many-to-many",
};

export function StoreKind({ kind, onKind }: { kind: DataModelKind; onKind: (k: DataModelKind) => void }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block">Data model</span>
      <select className={sel} value={kind} onChange={(e) => onKind(e.target.value as DataModelKind)}>
        {(Object.keys(KIND_LABEL) as DataModelKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
      </select>
    </label>
  );
}

export function EntityInspector({
  entityId, domain, card, stores, onPatch,
}: {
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
    <div className="space-y-4">
      <div>
        <p className="text-[13px] font-semibold text-neutral-600">Entity</p>
        <p className="text-sm font-medium">{entity.label}</p>
        <p className="text-xs text-neutral-600">About {entity.count.toLocaleString("en-GB")} records (example size, ours)</p>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block">Kept in</span>
        <select className={sel} value={card.store ?? ""} onChange={(e) => onPatch({ store: e.target.value || undefined })}>
          <option value="">Choose a database</option>
          {stores.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        {stores.length === 0 && <span className="mt-1 block text-xs text-orange-800">Add a database to the board first.</span>}
      </label>
      {outgoing.map((r) => {
        const value = card.storage?.[r.id];
        return (
          <fieldset key={r.id} className="space-y-1">
            <legend className="text-sm">
              {r.label ?? `${entity.label} to ${name(r.to)}`}
              <span className="ml-1 text-xs text-neutral-600">({CARDINALITY[r.cardinality]}, about {r.per} each)</span>
            </legend>
            {(Object.keys(STORAGE_HELP) as StorageChoice[]).map((s) => (
              <label key={s} className="flex min-h-11 items-start gap-2 text-sm">
                <input type="radio" name={`storage-${r.id}`} className="mt-1" checked={value === s} onChange={() => onPatch({ storage: { [r.id]: s } })} />
                <span>
                  <span className="block font-medium capitalize">{s}</span>
                  <span className="text-xs text-neutral-700">{STORAGE_HELP[s]}</span>
                </span>
              </label>
            ))}
          </fieldset>
        );
      })}
      {outgoing.length === 0 && <p className="text-sm text-neutral-600">No relationships start here; the cards that point at {entity.label} choose how they are stored.</p>}
    </div>
  );
}
