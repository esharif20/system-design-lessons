export type Summary = { id: string; title: string; pattern: string; tier: "warmup" | "core" | "stretch"; minutes: number };
export type Filter = { pattern: string; tier: string; minutes: number }; // "" and 0 mean any

export const TIER_LABEL = { warmup: "Warm-up", core: "Core", stretch: "Stretch" } as const;

export const filterProblems = <T extends Summary>(list: T[], f: Filter): T[] =>
  list.filter((p) => (!f.pattern || p.pattern === f.pattern) && (!f.tier || p.tier === f.tier) && (!f.minutes || p.minutes <= f.minutes));
