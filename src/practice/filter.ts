// The Practice index's filters: what each problem's status is, which problems show, and how the
// choice is kept in the URL. Pure.
import type { Sketch } from "./cards/sketch";
import type { Progress } from "./progress";

export type Summary = { id: string; title: string; pattern: string; tier: "warmup" | "core" | "stretch"; minutes: number; format: "predict" | "fix" | "add" | "pick" | "failure" | "key"; approaches: string[]; sketch?: Sketch };

export const TIER_LABEL = { warmup: "Warm-up", core: "Core", stretch: "Stretch" } as const;
export const FORMAT_LABEL = { predict: "Predict", fix: "Fix", add: "Add", pick: "Pick", failure: "Failure", key: "Key" } as const;
export const STATUS_LABEL = { due: "Due", tried: "Tried", new: "New", solved: "Solved" } as const;
export type Status = keyof typeof STATUS_LABEL;

// `last` is the progress store's "did the last attempt at this item fail", which also covers the
// question formats, whose passes are not kept in Progress.
export const isSolved = (id: string, progress: Progress, last: Readonly<Record<string, boolean>>): boolean => progress.solved.includes(id) || last[id] === false;

export function statusOf(id: string, due: ReadonlySet<string>, progress: Progress, last: Readonly<Record<string, boolean>>): Status {
  if (due.has(id)) return "due";
  if (isSolved(id, progress, last)) return "solved";
  return id in last || progress.seen[id]?.length ? "tried" : "new";
}

// An interview slice as a card (GH-93): its id has no level or seed, which the attempts' ids add.
export type System = { id: string; title: string; product: string; href: string; sketch?: Sketch };

export function systemStatus(id: string, last: Readonly<Record<string, boolean>>): Status {
  const mine = Object.keys(last).filter((k) => k.startsWith(`${id}.`));
  if (mine.some((k) => last[k] === false)) return "solved";
  return mine.length ? "tried" : "new";
}

// "" means any.
export type Filter = { pattern: string; status: string; format: string; tier: string; time: string };
export const NO_FILTER: Filter = { pattern: "", status: "", format: "", tier: "", time: "" };
export const FILTER_KEYS = Object.keys(NO_FILTER) as (keyof Filter)[];
export const TIMES = ["5", "10"] as const; // minutes or less

export function parseFilter(query: { get(name: string): string | null } | null): Filter {
  return Object.fromEntries(FILTER_KEYS.map((k) => [k, query?.get(k) ?? ""])) as Filter;
}

export function toQuery(f: Filter): string {
  const q = new URLSearchParams(FILTER_KEYS.filter((k) => f[k]).map((k) => [k, f[k]]));
  return q.size ? `?${q}` : "";
}

// A due problem may well have been solved before: the totals count it, whatever its status says.
export type Row = Summary & { status: Status; solved: boolean };

export const matches = (p: Row, f: Filter): boolean =>
  (!f.pattern || p.pattern === f.pattern) && (!f.status || p.status === f.status) && (!f.format || p.format === f.format) && (!f.tier || p.tier === f.tier) && (!f.time || p.minutes <= Number(f.time));

// How many problems a chip would show, with the other filters left as they are.
export const countFor = (rows: Row[], f: Filter, key: keyof Filter, value: string): number => rows.filter((p) => matches(p, { ...f, [key]: value })).length;
