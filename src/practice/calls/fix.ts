// GH-104: the smallest-fix call. A fix is counted in boxes added or removed plus settings changed, and
// it has to hold the shifted cases without losing the original ones.
import type { DesignGraph, GraphNode, ScenarioPublic, TestCase } from "@/src/contracts";
import { TYPE_LABEL } from "@/src/scenario/componentMeta";
import { scaleOp } from "@/src/slices/patch";
import { DUEL_REQUESTS, firstFailed, type FailedCheck, type Run } from "@/src/slices/sweep";

export type Shift = NonNullable<ScenarioPublic["shift"]>;
// undo: the board without this change. Absent for a box, whose arrows cannot be put back by rule.
export type Change = { text: string; undo?: (g: DesignGraph) => DesignGraph };

const SETTING: Record<string, string> = { hitRate: "hit rate", serviceMs: "service time", maxQueue: "queue limit", capacityKeys: "keys held", rps: "limit", inputTokens: "input tokens", outputTokens: "output tokens", storedGb: "data stored" };
const setting = (k: string) => SETTING[k] ?? k;

// Boxes pair up by id first, then by type, since a learner may delete a box and draw it again.
export function fixDiff(before: DesignGraph, after: DesignGraph, labelOf: (id: string) => string): Change[] {
  const pairs: [GraphNode, GraphNode][] = [];
  const left = new Set(before.nodes);
  const fresh: GraphNode[] = [];
  const take = (b: GraphNode, a: GraphNode) => {
    left.delete(b);
    pairs.push([b, a]);
  };
  for (const a of after.nodes) {
    const b = before.nodes.find((n) => n.id === a.id && n.type === a.type);
    if (b) take(b, a);
    else fresh.push(a);
  }
  const out: Change[] = [];
  for (const a of fresh) {
    const b = [...left].find((n) => n.type === a.type);
    if (b) take(b, a);
    else out.push({ text: `${labelOf(a.id)} added` });
  }
  for (const b of left) out.push({ text: `${b.label ?? TYPE_LABEL[b.type]} removed` });
  for (const [b, a] of pairs) {
    const put = (change: (n: GraphNode) => GraphNode) => (g: DesignGraph): DesignGraph => ({ ...g, nodes: g.nodes.map((n) => (n.id === a.id ? change(n) : n)) });
    if (a.profile !== b.profile) out.push({ text: `${labelOf(a.id)}: ${b.profile} to ${a.profile}`, undo: put((n) => ({ ...n, profile: b.profile })) });
    for (const k of [...new Set([...Object.keys(b.params), ...Object.keys(a.params)])].sort()) {
      const [was, now] = [b.params[k], a.params[k]];
      if (was === now) continue;
      const undo = put((n) => {
        const params = { ...n.params };
        if (was === undefined) delete params[k];
        else params[k] = was;
        return { ...n, params };
      });
      out.push({ text: `${labelOf(a.id)}: ${setting(k)} ${was ?? "default"} to ${now ?? "default"}`, undo });
    }
  }
  return out;
}

export const shiftCases = (cases: readonly TestCase[], shift: Shift): TestCase[] => cases.map((tc) => ({ ...scaleOp(tc, shift.op, shift.factor), label: shift.label }));

// The first check a board misses over some cases, or null when it holds them all.
async function firstMiss(graph: DesignGraph, cases: readonly TestCase[], run: Run): Promise<FailedCheck | null> {
  for (const tc of cases) {
    const miss = firstFailed(tc, await run(graph, tc, DUEL_REQUESTS));
    if (miss) return miss;
  }
  return null;
}

export type FixVerdict =
  | { ok: false; broke: "original" | "shifted"; check: FailedCheck; changes: string[] }
  | { ok: true; changes: string[]; spare: string[] }; // spare: changes the fix also holds without

export async function markFix(before: DesignGraph, after: DesignGraph, cases: readonly TestCase[], shift: Shift, run: Run, labelOf: (id: string) => string): Promise<FixVerdict> {
  const diff = fixDiff(before, after, labelOf);
  const changes = diff.map((c) => c.text);
  const shifted = shiftCases(cases, shift);
  // The original first: a fix that loses what already worked is the more useful thing to hear.
  const lost = await firstMiss(after, cases, run);
  if (lost) return { ok: false, broke: "original", check: lost, changes };
  const missed = await firstMiss(after, shifted, run);
  if (missed) return { ok: false, broke: "shifted", check: missed, changes };
  const spare: string[] = [];
  if (diff.length > shift.referenceDiff) {
    for (const c of diff) if (c.undo && !(await firstMiss(c.undo(after), [...cases, ...shifted], run))) spare.push(c.text);
  }
  return { ok: true, changes, spare };
}
