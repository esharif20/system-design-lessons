"use client";
import { useId, useState } from "react";
import { COMPONENT_TYPES, type ComponentType } from "@/src/contracts/components";
import { TYPE_TONE } from "@/src/whiteboard/kit";
import { ComponentIcon, TYPE_LABEL } from "./componentMeta";

export const DRAG_TYPE = "application/x-sdm-component";

// Tone swatches match the shapes on the board: one tone per category.
export const TONE_CLASS: Record<(typeof TYPE_TONE)[ComponentType], string> = {
  neutral: "bg-[#e8ecf3]",
  compute: "bg-[#cfe2fb]",
  memory: "bg-[#c4ebe4]",
  storage: "bg-[#ddd0f3]",
  async: "bg-[#f6e9b0]",
  model: "bg-[#f6cfe3]",
  blob: "bg-[#cdebd6]",
  index: "bg-[#fbdac0]",
};

// Groups follow what a part does in a design, so someone scanning for "where do files go" finds Storage.
export const GROUPS: readonly { id: string; label: string; types: readonly ComponentType[] }[] = [
  { id: "compute", label: "Compute", types: ["app_server", "worker", "load_balancer"] },
  { id: "storage", label: "Storage", types: ["database", "cache", "object_store", "search_index"] },
  { id: "messaging", label: "Messaging", types: ["queue"] },
  { id: "edge", label: "Edge", types: ["client", "cdn", "api_gateway", "rate_limiter"] },
  { id: "ai", label: "AI", types: ["llm_call"] },
];

// Search keywords beyond the label, so "s3" or "429" still finds the right part.
const ALIASES: Partial<Record<ComponentType, string>> = {
  cdn: "edge cache cloudfront cloudflare static",
  object_store: "s3 blob bucket files gcs",
  search_index: "elasticsearch opensearch full text query",
  api_gateway: "auth routing kong edge",
  worker: "consumer background job",
  rate_limiter: "throttle 429 token bucket",
  load_balancer: "lb proxy",
  app_server: "service api backend",
  database: "db sql postgres",
  queue: "kafka stream log",
  llm_call: "model llm ai",
  client: "user browser phone",
};

// A scenario's own list comes first within each group; every other type still shows, so any part
// can be drawn (GH-37: "the default palette shows all").
export function groupedPalette(scenarioPalette: readonly ComponentType[] = [], query = ""): { id: string; label: string; types: ComponentType[] }[] {
  const q = query.trim().toLowerCase();
  const matches = (t: ComponentType) => !q || `${TYPE_LABEL[t]} ${t.replace(/_/g, " ")} ${ALIASES[t] ?? ""}`.toLowerCase().includes(q);
  const rank = (t: ComponentType) => { const i = scenarioPalette.indexOf(t); return i < 0 ? 100 + COMPONENT_TYPES.indexOf(t) : i; };
  return GROUPS.map((g) => ({ ...g, types: g.types.filter(matches).sort((a, b) => rank(a) - rank(b)) })).filter((g) => g.types.length > 0);
}

type Add = (t: ComponentType) => void;
const ITEM =
  "flex min-h-11 items-center gap-2 rounded-lg border border-neutral-200 bg-white px-1.5 py-1 text-start text-[0.8125rem] font-medium leading-tight transition-[transform,border-color] duration-150 ease-out hover:border-[#004add] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#004add] active:scale-[0.97]";

function Item({ t, onAdd, wide }: { t: ComponentType; onAdd: Add; wide?: boolean }) {
  return (
    <button type="button" draggable onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, t)} onClick={() => onAdd(t)} className={`${ITEM} ${wide ? "text-sm" : ""}`}>
      <span className={`grid size-8 shrink-0 place-items-center rounded-md text-[#14181f] ${TONE_CLASS[TYPE_TONE[t]]}`}><ComponentIcon type={t} size={18} /></span>
      <span className="min-w-0">{TYPE_LABEL[t]}</span>
    </button>
  );
}

function Search({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="relative block">
      <span className="sr-only">Find a component</span>
      <svg aria-hidden width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-neutral-500"><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></svg>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Find a component"
        className="min-h-11 w-full rounded-lg border border-neutral-300 bg-white ps-8 pe-2 text-base text-[#14181f] placeholder:text-neutral-500 focus-visible:border-[#004add] focus-visible:outline-2 focus-visible:outline-[#004add]/30 sm:text-sm"
      />
    </label>
  );
}

// Desktop: a 248px column of grouped two-up tiles, all 13 visible at 1440x900. Phone: a bottom sheet
// with group tabs. Tablet: a 55px icon rail, groups split by hairlines.
// `labelled` (practice): the rail names each part under its icon, so nobody hovers to find out.
export function Palette({ palette, onAdd, sheet, rail, labelled }: { palette: readonly ComponentType[]; onAdd: Add; sheet?: boolean; rail?: boolean; labelled?: boolean }) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState("all");
  const tabsId = useId();
  const groups = groupedPalette(palette, query);
  const total = groups.reduce((n, g) => n + g.types.length, 0);

  if (rail) {
    return (
      // Labelled, the rail is taller than a 900px screen: it fades at the foot to say there is more,
      // with room below the last part so it can scroll clear of the fade.
      <nav data-board-keys aria-label="Component bar" data-fade={labelled ? "" : undefined} className={`flex ${labelled ? "w-[4.75rem] gap-1 pb-8 [scrollbar-width:none] [mask-image:linear-gradient(to_bottom,#000_calc(100%-2rem),transparent)]" : "w-[3.4375rem] gap-1.5 pb-3"} shrink-0 flex-col items-center overflow-y-auto border-e border-neutral-200 bg-white pt-3`}>
        {groupedPalette(palette).map((g, gi) => (
          <div key={g.id} role="group" aria-label={g.label} className={`flex flex-col items-center ${labelled ? "gap-0.5" : "gap-1.5"} ${gi ? `border-t border-neutral-200 ${labelled ? "pt-1" : "pt-1.5"}` : ""}`}>
            {g.types.map((t) => labelled ? (
              <button key={t} type="button" draggable onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, t)} onClick={() => onAdd(t)} className="group flex w-[4.25rem] flex-col items-center gap-0.5 rounded-lg px-0.5 py-0.5 text-[#14181f] transition-transform duration-150 ease-out focus-visible:outline-2 focus-visible:outline-[#004add] active:scale-[0.97] motion-reduce:transition-none">
                <span className={`grid size-8 place-items-center rounded-lg border border-neutral-200 transition-colors duration-150 group-hover:border-[#004add] ${TONE_CLASS[TYPE_TONE[t]]}`}><ComponentIcon type={t} size={18} /></span>
                <span className="line-clamp-2 text-center text-[0.6875rem] font-medium leading-[1.15]">{TYPE_LABEL[t]}</span>
              </button>
            ) : (
              <button key={t} type="button" draggable onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, t)} onClick={() => onAdd(t)} aria-label={TYPE_LABEL[t]} title={TYPE_LABEL[t]} className={`grid size-11 place-items-center rounded-xl border border-neutral-200 text-[#14181f] transition-[transform,border-color] duration-150 ease-out hover:border-[#004add] focus-visible:outline-2 focus-visible:outline-[#004add] active:scale-[0.97] ${TONE_CLASS[TYPE_TONE[t]]}`}>
                <ComponentIcon type={t} />
              </button>
            ))}
          </div>
        ))}
      </nav>
    );
  }

  const searching = COMPONENT_TYPES.length > 8;
  const empty = <p className="px-1 py-3 text-sm text-neutral-600">Nothing matches “{query}”. Try a shorter word.</p>;

  if (sheet) {
    const shown = tab === "all" || query ? groups : groups.filter((g) => g.id === tab);
    return (
      <nav data-board-keys aria-label="Component bar" className="flex flex-col gap-3 px-4 pb-4">
        {searching && <Search value={query} onChange={setQuery} />}
        {!query && (
          <div role="tablist" aria-label="Component groups" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">
            {[{ id: "all", label: "All" }, ...GROUPS].map((g) => (
              <button key={g.id} type="button" role="tab" id={`${tabsId}-${g.id}`} aria-selected={tab === g.id} onClick={() => setTab(g.id)} className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-medium ${tab === g.id ? "border-[#004add] bg-[#004add] text-white" : "border-neutral-300 bg-white text-[#14181f]"}`}>
                {g.label}
              </button>
            ))}
          </div>
        )}
        {/* A floor on the panel's height, so switching to a short group does not make the sheet jump. */}
        <div role={query ? undefined : "tabpanel"} aria-labelledby={query ? undefined : `${tabsId}-${tab}`} className="flex min-h-[30dvh] flex-col gap-3">
          {total === 0 ? empty : shown.map((g) => (
            <section key={g.id} aria-label={g.label}>
              {(tab === "all" || query) && <h3 className="pb-1.5 text-sm font-semibold text-neutral-700">{g.label}</h3>}
              <div className="grid grid-cols-2 gap-2">{g.types.map((t) => <Item key={t} t={t} onAdd={onAdd} wide />)}</div>
            </section>
          ))}
        </div>
      </nav>
    );
  }

  return (
    <nav data-board-keys aria-label="Component bar" className="hidden w-[15.5rem] shrink-0 flex-col gap-3 overflow-y-auto border-e border-neutral-200 bg-white p-3 lg:flex">
      {searching && <Search value={query} onChange={setQuery} />}
      {total === 0 ? empty : groups.map((g) => (
        <section key={g.id} aria-label={g.label}>
          <h3 className="px-0.5 pb-1.5 text-[0.8125rem] font-semibold text-neutral-700">{g.label}</h3>
          <div className="grid grid-cols-2 gap-1.5">{g.types.map((t) => <Item key={t} t={t} onAdd={onAdd} />)}</div>
        </section>
      ))}
      <p className="px-0.5 text-[0.8125rem] leading-snug text-neutral-600">Click, press Enter or drag onto the board, then draw arrows between boxes.</p>
    </nav>
  );
}
