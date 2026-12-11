// Grading for LSM lab problems (GH-88). A design is a set of engine settings; it is recognised by tags,
// as index choices are, and checked on the engine's seeded counters.
import type { LabCheck, LsmSettings, Problem, Tag } from "@/src/contracts";
import { pick, type Match } from "@/src/problems/classify";
import { DEFAULT_CONFIG, type LsmConfig, type LsmCounters, type LsmWorkload } from "./lsm";
import type { LabVerdict } from "./grade";

type LabProblem = Pick<Problem, "lab">;
const spec = (p: LabProblem) => p.lab!.lsm!;

// The engine as the learner set it: our defaults, then the problem's start, then their choices.
export function settingsOf(p: LabProblem, chosen: LsmSettings = {}): LsmSettings {
  return { ...spec(p).start, ...chosen };
}

export function toConfig(s: LsmSettings): LsmConfig {
  const { compactionRate, ...rest } = s;
  const defined = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)) as Partial<LsmConfig>;
  return { ...DEFAULT_CONFIG, ...defined, compactionRate: compactionRate === undefined || compactionRate === null ? Infinity : compactionRate };
}

export const configOf = (p: LabProblem, chosen: LsmSettings = {}): LsmConfig => toConfig(settingsOf(p, chosen));

export function workloadOf(p: LabProblem): LsmWorkload {
  const w = spec(p).workload;
  return { ...w, deleteShare: w.deleteShare ?? 0, absentShare: w.absentShare ?? 0, seed: w.seed ?? 1 };
}

// Bloom filters in bands: none, small (under 7 bits a key), enough (7 to 12), large (over 12).
const bloomBand = (bits: number) => (bits <= 0 ? "none" : bits < 7 ? "small" : bits <= 12 ? "enough" : "large");
const compare = (v: number, start: number) => (v > start ? "more" : v < start ? "less" : "same");

export function lsmTags(p: LabProblem, chosen: LsmSettings = {}): Tag[] {
  const start = configOf(p);
  const c = configOf(p, chosen);
  if (c.engine === "btree") return ["engine:btree", `page:${compare(c.pageBytes, start.pageBytes)}`];
  return [
    "engine:lsm",
    `compaction:${c.compaction}`,
    `bloom:${bloomBand(c.bitsPerKey)}`,
    `memtable:${compare(c.memtableKeys, start.memtableKeys)}`,
    `bandwidth:${Number.isFinite(c.compactionRate) ? compare(c.compactionRate, start.compactionRate) : start.compactionRate === Infinity ? "same" : "more"}`,
  ];
}

export function checkLsm(checks: LabCheck[], k: LsmCounters): LabVerdict[] {
  const n = (v: number) => String(+v.toPrecision(3));
  return checks.map((c) => ({
    id: c.id,
    label: c.label,
    passed: !c.metric || c.max === undefined || k[c.metric] <= c.max,
    ...(c.metric && c.max !== undefined && { actual: `${n(k[c.metric])} / ${n(c.max)}` }),
  }));
}

export function classifyLsm(p: Pick<Problem, "lab" | "approaches" | "wrong">, chosen: LsmSettings): { tags: Tag[]; match: Match } {
  const tags = lsmTags(p, chosen);
  return { tags, match: pick(tags, p.approaches, p.wrong) };
}
