// GH-87: the interviewer's follow-ups in Reason, picked by code from the scenario's own list and filled
// with this attempt's numbers. No model call: a trigger either holds for the attempt or it does not.
import type { DesignGraph, FollowUp, FollowUpTrigger, OpCounts, SimResult } from "@/src/contracts";
import { TYPE_LABEL } from "./componentMeta";

export type Attempt = {
  graph?: DesignGraph;
  runs?: { label: string; result: SimResult }[]; // one per test case, in the scenario's order
  counts?: OpCounts[]; // model scenarios
};
export type AskedFollowUp = { id: string; text: string; level: FollowUp["level"] };

export const MIN_ASKED = 2;
export const MAX_ASKED = 3;

type Slots = Record<string, string>;
const pct = (x: number) => String(Math.round(x * 100));
const fmt = (n: number) => String(Number(n.toPrecision(3)));

function nodeName(graph: DesignGraph | undefined, id: string) {
  const n = graph?.nodes.find((x) => x.id === id);
  if (!n) return "busiest part";
  return n.label?.trim() || TYPE_LABEL[n.type].toLowerCase();
}

// The slots a trigger fills when it holds, or null when it does not hold for this attempt.
function check(t: FollowUpTrigger, a: Attempt): Slots | null {
  const types = new Set(a.graph?.nodes.map((n) => n.type) ?? []);
  switch (t.kind) {
    case "always":
      return {};
    case "has_node":
      return a.graph && types.has(t.nodeType) ? { node: TYPE_LABEL[t.nodeType].toLowerCase() } : null;
    case "lacks_node":
      return a.graph && !types.has(t.nodeType) ? { node: TYPE_LABEL[t.nodeType].toLowerCase() } : null;
    case "utilisation": {
      // The worst case across runs: the busiest node of the type asked for.
      let best: Slots | null = null;
      let top = t.above;
      for (const r of a.runs ?? []) {
        for (const n of r.result.nodes) {
          const type = a.graph?.nodes.find((x) => x.id === n.id)?.type;
          if (t.nodeType && type !== t.nodeType) continue;
          if (n.utilisation > top) {
            top = n.utilisation;
            best = { node: nodeName(a.graph, n.id), util: pct(n.utilisation), case: r.label };
          }
        }
      }
      return best;
    }
    case "p99": {
      let best: Slots | null = null;
      let top = t.above;
      for (const r of a.runs ?? []) {
        for (const [op, m] of Object.entries(r.result.ops)) {
          if (t.op && op !== t.op) continue;
          if (m.p99Ms > top) {
            top = m.p99Ms;
            best = { p99: String(Math.round(m.p99Ms)), op, case: r.label };
          }
        }
      }
      return best;
    }
    case "error_rate": {
      let best: Slots | null = null;
      let top = t.above;
      for (const r of a.runs ?? []) {
        for (const m of Object.values(r.result.ops)) {
          if (m.errorRate > top) {
            top = m.errorRate;
            best = { errors: fmt(m.errorRate * 100), case: r.label };
          }
        }
      }
      return best;
    }
    case "count_over": {
      const c = a.counts?.find((x) => x.op === t.op);
      if (!c || c.error) return null;
      const got = c[t.metric];
      return got > t.max ? { count: fmt(got), max: fmt(t.max), op: c.label } : null;
    }
  }
}

// A slot with no value stays readable rather than showing braces.
export function fill(template: string, slots: Slots): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => slots[k] ?? "this");
}

// Triggered follow-ups first, in the order they were written (the author ranks them); then the
// fallbacks until there are two; never more than three.
export function pickFollowUps(list: readonly FollowUp[], attempt: Attempt): AskedFollowUp[] {
  const hit: AskedFollowUp[] = [];
  const always: AskedFollowUp[] = [];
  for (const f of list) {
    const slots = check(f.trigger, attempt);
    if (!slots) continue;
    (f.trigger.kind === "always" ? always : hit).push({ id: f.id, text: fill(f.question, slots), level: f.level });
  }
  const out = hit.slice(0, MAX_ASKED);
  for (const f of always) {
    if (out.length >= MIN_ASKED) break;
    out.push(f);
  }
  return out;
}
