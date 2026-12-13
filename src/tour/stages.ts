// The guided first run (GH-108), without React: the stages, the arrows the learner draws, what
// is wrong with an arrow that is not one of them, and captions made from the numbers of their run.
import type { DesignGraph, SimResult, TestCase } from "@/src/contracts";
import type { RequestTrace } from "@/src/sim/des";
import { leftOut } from "@/src/labs/design/leftOut";
import { ms } from "@/src/scenario/runs";
import { opLabel } from "@/src/slices/doc";
import { gbpMonth } from "@/src/slices/format";
import { scene } from "@/src/whiteboard/read/suggest";
import type { CanvasElement } from "@/src/whiteboard/types";

// Three chapters, each ending in a run: follow a click, make a link, count the clicks. Then break it.
export const STAGES = ["parts", "connect", "understood", "run", "p99", "follow", "boxes", "write", "runWrite", "made", "count", "runCount", "lag", "cost", "checks", "real", "verdict", "replay", "event", "break", "broken", "mend", "call"] as const;
export type Stage = (typeof STAGES)[number];
// The steps the learner counts. Reading one run's output is one step, however many stops it has.
const STEP: Record<Stage, number> = { parts: 1, connect: 2, understood: 2, run: 3, p99: 4, follow: 4, boxes: 4, write: 5, runWrite: 5, made: 5, count: 6, runCount: 6, lag: 6, cost: 6, checks: 6, real: 7, verdict: 7, replay: 7, event: 7, break: 8, broken: 8, mend: 8, call: 9 };
export const STEPS = 9;
// Read inside the Run for real dialog. Closing it at any of them goes on to what comes after.
export const IN_REPLAY: ReadonlySet<Stage> = new Set(["verdict", "replay", "event"]);
export const stepOf = (s: Stage) => STEP[s];

export type Chapter = 1 | 2 | 3;
export const chapterOf = (s: Stage): Chapter => (STAGES.indexOf(s) < STAGES.indexOf("write") ? 1 : STAGES.indexOf(s) < STAGES.indexOf("count") ? 2 : 3);
// Each chapter's drawing stage, where it goes once every arrow is in, and what its run leads to.
export const DRAW: Record<Chapter, Stage> = { 1: "connect", 2: "write", 3: "count" };
export const DRAWN: Partial<Record<Stage, Stage>> = { connect: "understood", write: "runWrite", count: "runCount" };
export const READ: Partial<Record<Stage, Stage>> = { run: "p99", runWrite: "made", runCount: "lag" };
export const isDraw = (s: Stage) => s in DRAWN;

export const showsReplay = (s: Stage) => s === "real" || IN_REPLAY.has(s);
// The tour's replay opens on the case where something happens.
export const eventFirst = (cases: readonly TestCase[]): TestCase[] => [...cases].sort((a, b) => Number(b.failures.length > 0) - Number(a.failures.length > 0));

// GH-121: the boxes the view is fitted to. With room for them all it is the whole drawing, which then holds
// still from step to step. A phone shows the two to join, or the ones the card names, at a size to press.
export function boxesOf(s: Stage, link: Link, phone: boolean): readonly PartId[] {
  if (phone && isDraw(s)) return [link.from, link.to];
  if (phone && (s === "follow" || s === "boxes" || s === "break" || s === "broken")) return ["app", "cache", "db"];
  return s === "parts" || !phone ? (Object.keys(NAME) as PartId[]) : partsIn(chapterOf(s));
}

export type Pane = "board" | "runs";
const IN_RESULTS: ReadonlySet<Stage> = new Set(["p99", "made", "lag", "cost", "checks"]);
// Phones show one pane at a time: where each stage's target is.
export const paneOf = (s: Stage): Pane => (IN_RESULTS.has(s) ? "runs" : "board");
// A run that finishes while the learner waits for it is read in the results, so that pane opens for it.
export const paneAfterRun = (s: Stage): Pane => paneOf(READ[s] ?? s);
export const canRun = (s: Stage) => STAGES.indexOf(s) >= STAGES.indexOf("run") && !isDraw(s);

// The reference design's own boxes, under its own names.
export const NAME = {
  client: "Visitors", lb: "Load balancer", app: "Redirect service", cache: "Hot links", db: "Links",
  gateway: "Gateway", writer: "Create service", codes: "Code counter",
  queue: "Click queue", counter: "Click counter", clicks: "Click store",
} as const;
export type PartId = keyof typeof NAME;
const ADDED: Record<Chapter, readonly PartId[]> = { 1: ["client", "lb", "app", "cache", "db"], 2: ["gateway", "writer", "codes"], 3: ["queue", "counter", "clicks"] };
export const partsIn = (c: Chapter): PartId[] => ([1, 2, 3] as const).filter((n) => n <= c).flatMap((n) => [...ADDED[n]]);

// `ops`: the requests an arrow carries, set for the learner when it lands, as a drawn arrow carries all.
// `always`: a second call that is made whatever the first one said, though the first went to a cache.
export type Link = { from: PartId; to: PartId; why: string; chapter: Chapter; ops?: readonly string[]; async?: boolean; always?: boolean };
export const LINKS: readonly Link[] = [
  { chapter: 1, from: "client", to: "lb", why: "Every click starts with a visitor." },
  { chapter: 1, from: "lb", to: "app", ops: ["redirect", "click_event"], why: "It shares the clicks between the copies of this service." },
  { chapter: 1, from: "app", to: "cache", ops: ["redirect"], why: "It looks here first, as popular links are kept in memory." },
  { chapter: 1, from: "app", to: "db", ops: ["redirect"], why: "When a link is not in memory, it looks the short code up here." },
  { chapter: 2, from: "lb", to: "gateway", ops: ["create"], why: "Now someone makes a link. The gateway checks who is asking." },
  { chapter: 2, from: "gateway", to: "writer", ops: ["create"], why: "Making links is a job of its own, kept apart from the clicks." },
  { chapter: 2, from: "writer", to: "codes", ops: ["create"], why: "It takes a number here to turn into a code, so no two links match." },
  { chapter: 2, from: "writer", to: "db", ops: ["create"], always: true, why: "It saves the new link here, where clicks will look for it." },
  { chapter: 3, from: "app", to: "queue", ops: ["click_event"], async: true, why: "It leaves a message for each click here, and does not wait." },
  { chapter: 3, from: "queue", to: "counter", ops: ["click_event"], why: "Workers take the messages from here when they can." },
  { chapter: 3, from: "counter", to: "clicks", ops: ["click_event"], why: "They add each batch to the counts kept here." },
];
export const CACHE_LINK = LINKS[2];
export const linksIn = (c: Chapter) => LINKS.filter((l) => l.chapter <= c);
const nameOf = (id: string) => NAME[id as PartId] ?? "another box";

// What a chapter runs: the boxes it has reached, so one still waiting for its arrows costs nothing.
export function boardIn(g: DesignGraph, c: Chapter): DesignGraph {
  const later = new Set<string>((Object.keys(NAME) as PartId[]).filter((id) => !partsIn(c).includes(id)));
  return later.size ? { ...g, nodes: g.nodes.filter((n) => !later.has(n.id)), edges: g.edges.filter((e) => !later.has(e.from) && !later.has(e.to)) } : g;
}
// And the requests it sends: each kind at its full rate, with the checks that are about them.
const SENT: Record<Chapter, readonly string[]> = { 1: ["redirect"], 2: ["redirect", "create"], 3: ["redirect", "create", "click_event"] };
export function casesIn(cases: readonly TestCase[], c: Chapter): TestCase[] {
  if (c === 3) return [...cases];
  // Nothing counts clicks yet, so a case about losing the counts waits for the last chapter.
  return cases.filter((tc) => tc.failures.length === 0).map((tc) => {
    const ops = tc.load.operations.filter((o) => SENT[c].includes(o.name));
    const share = ops.reduce((t, o) => t + o.share, 0);
    return {
      ...tc,
      label: c === 1 ? "Clicks alone, at the rate of a viral link" : "Clicks and new links together",
      load: { ...tc.load, rps: Math.round(tc.load.rps * share), operations: ops.map((o) => ({ ...o, share: o.share / share })) },
      invariants: tc.invariants.filter((i) => i.kind !== "queue_lag_below" && !(i.kind === "p99_below" && i.op && !SENT[c].includes(i.op))),
    };
  });
}

export const hasLink = (g: DesignGraph, l: Link) => g.edges.some((e) => e.from === l.from && e.to === l.to);
// The arrow to draw next: the first the read graph does not have. They may be drawn out of order.
export const nextLink = (g: DesignGraph, links: readonly Link[] = LINKS): number => links.findIndex((l) => !hasLink(g, l));

// An arrow drawn before its turn is kept, and said to be right. Null: none is ahead of the one asked for.
export function early(g: DesignGraph, links: readonly Link[]): string | null {
  const at = nextLink(g, links);
  const ahead = at < 0 ? undefined : links.find((l, i) => i > at && hasLink(g, l));
  return ahead ? `${NAME[ahead.from]} → ${NAME[ahead.to]} is right too, so it stays. This one goes from ${NAME[links[at].from]} to ${NAME[links[at].to]}.` : null;
}

type Arrow = { id: string; from?: string; to?: string };
export function arrowsOf(elements: readonly CanvasElement[]): Arrow[] {
  const s = scene(elements);
  const part = (b: { elementId: string } | null | undefined) => {
    const main = b && s.owner.get(b.elementId);
    return main ? ((s.byId.get(main)?.customData?.sdm as { id?: string } | undefined)?.id ?? main) : undefined;
  };
  return s.live.filter((e) => e.type === "arrow").map((a) => ({ id: a.id, from: part(a.startBinding), to: part(a.endBinding) }));
}

// Arrows that are not one of the tour's, the second copy of one included: each copy is another call.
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
  if (a.from === "cache" && a.to === "db") return "I read that as Hot links → Links. Here the redirect service does the asking, so start at Redirect service and end at Links.";
  if (LINKS.some((l) => l.from === a.from && l.to === a.to)) return `${from} → ${to} is already there. This one goes from ${NAME[want.from]} to ${NAME[want.to]}.`;
  return `I read that as ${from} → ${to}. This one goes from ${NAME[want.from]} to ${NAME[want.to]}.`;
}

// ---- the run, in numbers -----------------------------------------------------------------------------

type Timed = { ms: number; limitMs: number };
export type Facts = { op: string; p99Ms: number; limitMs: number; sentRps: number; dbRps: number; dbBusy: number; create?: Timed; lag?: Timed; costUsd: number; budgetUsd: number; met: number; total: number; outage?: string };

export function factsOf(cases: readonly TestCase[], sims: readonly SimResult[]): Facts | null {
  const [tc, sim] = [cases[0], sims[0]];
  const p99 = tc?.invariants.find((i) => i.kind === "p99_below");
  const budget = tc?.invariants.find((i) => i.kind === "monthly_cost_below");
  if (!sim || p99?.kind !== "p99_below" || !p99.op || budget?.kind !== "monthly_cost_below") return null;
  const node = (id: PartId) => sim.nodes.find((n) => n.id === id);
  const checks = sims.flatMap((s) => s.invariants);
  const create = tc.invariants.find((i) => i.kind === "p99_below" && i.op === "create");
  const lag = tc.invariants.find((i) => i.kind === "queue_lag_below");
  const outage = cases.flatMap((c) => c.failures).find((x) => x.op === "click_event" && x.kind === "down");
  return {
    op: p99.op,
    p99Ms: sim.ops[p99.op]?.p99Ms ?? 0,
    limitMs: p99.ms,
    sentRps: node("client")?.throughputRps ?? 0,
    dbRps: node("db")?.throughputRps ?? 0,
    dbBusy: node("db")?.utilisation ?? 0,
    ...(create?.kind === "p99_below" && { create: { ms: sim.ops.create?.p99Ms ?? 0, limitMs: create.ms } }),
    ...(lag?.kind === "queue_lag_below" && { lag: { ms: sim.queueLagMs?.p99Ms ?? 0, limitMs: lag.ms } }),
    costUsd: sim.monthlyCostUsd,
    budgetUsd: budget.usd,
    met: checks.filter((c) => c.pass).length,
    total: checks.length,
    ...(outage && { outage: `${outage.durationS} seconds` }),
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
    case "made":
      return f.create ? {
        figure: ms(f.create.ms),
        text: `Making a link took up to ${ms(f.create.ms)} for 99 in every 100, and the check allows ${ms(f.create.limitMs)}. It is slower than a click because the link has to be saved before we answer. Clicks still came back within ${ms(f.p99Ms)}.`,
      } : null;
    case "lag":
      return f.lag ? {
        figure: ms(f.lag.ms),
        text: `Queue lag: how long a click message waited to be counted, at p99. The counts may run ${f.lag.limitMs / 1000} seconds behind. No visitor waits for them: redirect p99 is ${ms(f.p99Ms)}.`,
      } : null;
    case "cost":
      return { figure: gbpMonth(f.costUsd), text: `What these boxes cost a month, against a budget of ${gbpMonth(f.budgetUsd)}. A design that is fast but ${f.costUsd < f.budgetUsd ? "over budget would still fail" : "over budget still fails"}.` };
    case "checks":
      return { figure: `${f.met} of ${f.total}`, text: f.met === f.total ? `Speed, errors and cost each have a check, and yours meets every one.${f.outage ? ` The second list is the same load with the click store down for ${f.outage}. The queue held those clicks until it came back, so none were lost.` : ""}` : "Speed, errors and cost each have a check. A design holds only when every one is met, and a red dot marks one that is not." };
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

// ---- one click, followed -----------------------------------------------------------------------------

const took = (n: number) => (n < 10 ? `${n.toFixed(1)} ms` : ms(n));
const hopsOf = (t: RequestTrace) => t.hops.map((h) => `${nameOf(h.nodeId)} ${took(h.travelMs + h.waitMs + h.workMs)}`).join(", ");
// Two clicks from the run just made: one in the middle, and one among the slowest.
export function sayTrace(traces: readonly RequestTrace[]): Said | null {
  const [mid, slow] = [traces.find((t) => t.kind === "median"), traces.find((t) => t.kind === "p99")];
  if (!mid || !slow) return null;
  const missed = slow.hops.some((h) => h.nodeId === "db") && !mid.hops.some((h) => h.nodeId === "db");
  return {
    figure: took(mid.totalMs),
    text: `One click from the middle of that run: ${hopsOf(mid)}. One of the slowest took ${took(slow.totalMs)}: ${hopsOf(slow)}. ${missed ? "Its link was not in memory, so it had to ask the database." : "The extra time went on waiting in line."}`,
  };
}
