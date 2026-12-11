"use client";
// Filter chips with counts. One value to a group; pressing the chosen chip again clears it.
import { countFor, FORMAT_LABEL, STATUS_LABEL, TIER_LABEL, TIMES, type Filter, type Row } from "./filter";

type Props = { rows: Row[]; filter: Filter; set: (key: keyof Filter, value: string) => void };

export function CatalogueFilters({ rows, filter, set }: Props) {
  const present = (key: "format" | "tier") => new Set<string>(rows.map((r) => r[key]));
  const groups: { key: keyof Filter; label: string; options: [string, string][] }[] = [
    { key: "status", label: "Status", options: Object.entries(STATUS_LABEL) },
    { key: "format", label: "Format", options: Object.entries(FORMAT_LABEL).filter(([v]) => present("format").has(v)) },
    { key: "tier", label: "Tier", options: Object.entries(TIER_LABEL).filter(([v]) => present("tier").has(v)) },
    { key: "time", label: "Time", options: TIMES.map((t) => [t, `${t} min or less`]) },
  ];
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-3">
      {groups.map((g) => (
        <fieldset key={g.key} className="flex min-w-0 flex-wrap items-center gap-1.5">
          <legend className="sr-only">{g.label}</legend>
          <span aria-hidden="true" className="t-caption me-0.5 w-full lg:w-auto">{g.label}</span>
          {g.options.map(([value, label]) => {
            const on = filter[g.key] === value;
            const n = countFor(rows, filter, g.key, value);
            return (
              <button
                key={value}
                type="button"
                aria-pressed={on}
                disabled={!on && n === 0}
                onClick={() => set(g.key, on ? "" : value)}
                className="t-label inline-flex min-h-11 items-center gap-1.5 rounded-full border border-grid-major bg-paper px-3 transition-colors hover:border-ink disabled:text-muted disabled:opacity-60 disabled:hover:border-grid-major aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper lg:min-h-8"
              >
                {label} <span className="num text-xs opacity-70">{n}</span>
              </button>
            );
          })}
        </fieldset>
      ))}
    </div>
  );
}
