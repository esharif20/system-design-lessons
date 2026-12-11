// The guided first run (GH-108), without React: the stages, the four arrows the learner draws, what
// is wrong with an arrow that is not one of them, and captions made from the numbers of their run.
import type { DesignGraph, SimResult, TestCase } from "@/src/contracts";
import { leftOut } from "@/src/labs/design/leftOut";
import { ms } from "@/src/scenario/runs";
import { opLabel } from "@/src/slices/doc";
import { gbpMonth } from "@/src/slices/format";
import { scene } from "@/src/whiteboard/read/suggest";
import type { CanvasElement } from "@/src/whiteboard/types";

export const STAGES = ["parts", "connect", "understood", "run", "p99", "boxes", "cost", "checks", "break", "broken", "mend", "call"] as const;
export type Stage = (typeof STAGES)[number];
// The seven steps the learner counts. Reading the output is one step with four stops.
const STEP: Record<Stage, number> = { parts: 1, connect: 2, understood: 3, run: 4, p99: 5, boxes: 5, cost: 5, checks: 5, break: 6, broken: 6, mend: 6, call: 7 };
export const STEPS = 7;
export const stepOf = (s: Stage) => STEP[s];

export type Pane = "board" | "runs";
// Phones show one pane at a time: where each stage's target is.
export const paneOf = (s: Stage): Pane => (s === "p99" || s === "cost" || s === "checks" ? "runs" : "board");
// A run that finishes during "run" is read in the results, so that pane opens for it.
export const paneAfterRun = (s: Stage): Pane => (s === "run" ? "runs" : paneOf(s));
export const canRun = (s: Stage) => STAGES.indexOf(s) >= STAGES.indexOf("run");

export const NAME = { client: "Visitors", lb: "Load balancer", app: "Link service", cache: "Cache", db: "Database" } as const;
export type PartId = keyof typeof NAME;
export type Link = { from: PartId; to: PartId; why: string };
export const LINKS: readonly Link[] = [
  { from: "client", to: "lb", why: "Every click starts with a visitor." },
  { from: "lb", to: "app", why: "The load balancer shares the clicks between copies of the link service." },
  { from: "app", to: "cache", why: "The link service looks in memory first." },
  { from: "app", to: "db", why: "When the cache does not have the link, the service asks the database." },
];
export const CACHE_LINK = LINKS[2];
const nameOf = (id: string) => NAME[id as PartId] ?? "another box";

export const hasLink = (g: DesignGraph, l: Link) => g.edges.some((e) => e.from === l.from && e.to === l.to);
// The arrow to draw next: the first the read graph does not have. They may be drawn out of order.
export const nextLink = (g: DesignGraph, links: readonly Link[] = LINKS): number => links.findIndex((l) => !hasLink(g, l));

type Arrow = { id: string; from?: string; to?: string };
export function arrowsOf(elements: readonly CanvasElement[]): Arrow[] {
  const s = scene(elements);
  const part = (b: { elementId: string } | null | undefined) => {
    const main = b && s.owner.get(b.elementId);
    return main ? ((s.byId.get(main)?.customData?.sdm as { id?: string } | undefined)?.id ?? main) : undefined;
  };
  return s.live.filter((e) => e.type === "arrow").map((a) => ({ id: a.id, from: part(a.startBinding), to: part(a.endBinding) }));
}

// Arrows that are not one of the four, the second copy of one included: each copy is another call.
export function strays(elements: readonly CanvasElement[]): Arrow[] {
  const seen = new Set<string>();
  return arrowsOf(elements).filter((a) => {
    const k = `${a.from}>${a.to}`;
    if (!seen.has(k) && LINKS.some((l) => l.from === a.from && l.to === a.to)) {
      seen.add(k);
      return false;
    }
    return true;
  });
}

// Why the newest arrow is not the one asked for, in one line. Null: nothing wrong has been drawn.
export function whyNot(elements: readonly CanvasElement[], want: Link): string | null {
  const a = strays(elements).at(-1);
  if (!a) return null;
  if (!a.from || !a.to) {
    const why = leftOut(elements).find((x) => x.elementId === a.id)?.why ?? "not attached to a component at both ends";
    return `That arrow is ${why}. Press inside ${NAME[want.from]} and let go inside ${NAME[want.to]}.`;
  }
  const [from, to] = [nameOf(a.from), nameOf(a.to)];
  if (a.from === a.to) return `That arrow starts and ends on ${from}. Let go inside ${NAME[want.to]}.`;
  if (a.from === want.to && a.to === want.from) return `I read that as ${from} → ${to}, which is the wrong way round. ${NAME[want.from]} makes this call, so start there.`;
  if (a.from === "cache" && a.to === "db") return "I read that as Cache → Database. Here the link service does the asking, so start at Link service.";
  if (LINKS.some((l) => l.from === a.from && l.to === a.to)) return `${from} → ${to} is already there. This one goes from ${NAME[want.from]} to ${NAME[want.to]}.`;
  return `I read that as ${from} → ${to}. This one goes from ${NAME[want.from]} to ${NAME[want.to]}.`;
}

// ---- the run, in numbers -----------------------------------------------------------------------------

export type Facts = { op: string; p99Ms: number; limitMs: number; sentRps: number; dbRps: number; dbBusy: number; costUsd: number; budgetUsd: number; met: number; total: number };

export function factsOf(cases: readonly TestCase[], sims: readonly SimResult[]): Facts | null {
  const [tc, sim] = [cases[0], sims[0]];
  const p99 = tc?.invariants.find((i) => i.kind === "p99_below");
  const budget = tc?.invariants.find((i) => i.kind === "monthly_cost_below");
  if (!sim || p99?.kind !== "p99_below" || !p99.op || budget?.kind !== "monthly_cost_below") return null;
  const node = (id: PartId) => sim.nodes.find((n) => n.id === id);
  const checks = sims.flatMap((s) => s.invariants);
  return {
    op: p99.op,
    p99Ms: sim.ops[p99.op]?.p99Ms ?? 0,
    limitMs: p99.ms,
    sentRps: node("client")?.throughputRps ?? 0,
    dbRps: node("db")?.throughputRps ?? 0,
    dbBusy: node("db")?.utilisation ?? 0,
    costUsd: sim.monthlyCostUsd,
    budgetUsd: budget.usd,
    met: checks.filter((c) => c.pass).length,
    total: checks.length,
  };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
export type Said = { figure: string; text: string };

export function say(stage: Stage, f: Facts, base?: Facts): Said | null {
  const op = opLabel(f.op);
  switch (stage) {
    case "p99":
      return {
        figure: ms(f.p99Ms),
        text: `${op} p99: 99 in every 100 came back within ${ms(f.p99Ms)}. The check asks for under ${ms(f.limitMs)}, so it ${f.p99Ms < f.limitMs ? "holds" : "fails"}.`,
      };
    case "boxes": {
      const reach = f.sentRps ? f.dbRps / f.sentRps : 0;
      return {
        figure: pct(f.dbBusy),
        text: f.dbBusy < 0.85
          ? `The badge on each box is how busy it is. The database is calm because the cache answers first: only ${Math.round(reach * 100)} in every 100 requests got that far.`
          : `The badge on each box is how busy it is. The database is under strain: ${Math.round(reach * 100)} in every 100 requests reached it.`,
      };
    }
    case "cost":
      return { figure: gbpMonth(f.costUsd), text: `What these boxes cost a month, against a budget of ${gbpMonth(f.budgetUsd)}. A design that is fast but ${f.costUsd < f.budgetUsd ? "over budget would still fail" : "over budget still fails"}.` };
    case "checks":
      return { figure: `${f.met} of ${f.total}`, text: f.met === f.total ? "Speed, errors and cost each have a check. A design holds only when every one is met, and yours does." : "Speed, errors and cost each have a check. A design holds only when every one is met, and a red dot marks one that is not." };
    case "broken": {
      const climb = base ? `went from ${ms(base.p99Ms)} to ${ms(f.p99Ms)}` : `is now ${ms(f.p99Ms)}`;
      return {
        figure: ms(f.p99Ms),
        text: f.dbBusy > 1
          ? `Every click now reaches the database, at ${f.dbBusy.toFixed(1)} times what it can serve. Requests queue behind each other, so ${f.op} p99 ${climb}.`
          : `Every click now reaches the database, which is ${pct(f.dbBusy)} busy, and ${f.op} p99 ${climb}.`,
      };
    }
    default:
      return null;
  }
}
