// What a Run for real says: one verdict, then only the boxes worth a look, in plain words. A steady test
// puts the model beside the replay; a test with a failure or a surge in it shows before, during and after.
import type { DesignGraph } from "@/src/contracts";
import { missesTo, waitingAt, type BoxPhase, type DesignRun, type NodeRun, type QueueRun, type Rates } from "./run";
import { changed, type Phase } from "./phases";

export type Tone = "ok" | "warn" | "bad";
export type Cell = { text: string; tone: Tone };
export type Row = {
  id: string;
  label: string;
  cells: Cell[]; // one for each of the story's columns
  line: string;
  knob?: string; // the setting on the board that changes it
  tone: Tone;
  notable: boolean;
};
export type Story = {
  tone: Tone;
  head: "Holds" | "Partly holds" | "Doesn't hold";
  text: string;
  event?: { title: string; from: number; to: number };
  columns: string[];
  rows: Row[];
  idle: string[]; // boxes nothing reaches
};

const NEAR = 0.8; // busy enough to be worth watching
const OVER = 1.005; // full, with a little room for rounding
const FEW = 0.005; // failing requests: below this it is noise
type Label = (id: string) => string;

const count = (x: number) => Math.round(x).toLocaleString("en-GB");
export const per = (r: number) => (r >= 10 ? count(r) : r.toFixed(1).replace(/\.0$/, ""));
// "<1%" rather than 0% or 100% of something that is not quite.
export const pct = (r: number) => (r > 0 && r < 0.01 ? "<1%" : r < 1 && r > 0.99 ? "over 99%" : `${Math.round(r * 100)}%`);
const secs = (s: number) => `${Math.round(s * 10) / 10} s`;
const list = (xs: string[]) => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const total = (r: Rates) => r.reads + r.writes;
export const opName = (op: string) => op.charAt(0).toUpperCase() + op.slice(1).replace(/_/g, " ");
// "39,600 reads a second": the kind that did not happen is left out.
const took = ({ reads, writes }: Rates) => (reads && writes ? `${per(reads)} reads and ${per(writes)} writes a second` : `${per(reads || writes)} ${reads ? "reads" : "writes"} a second`);

const traffic = (n: NodeRun, p: number) => total(n.phases[p].arrived);
const busyOf = (b: BoxPhase) => b.catching ?? b.busy ?? 0;
const busyTone = (u: number): Tone => (u > OVER ? "bad" : u >= NEAR ? "warn" : "ok");
// A second's worth of messages is work in progress, not a backlog.
const piledUp = (q: QueueRun, waiting: number, p: number) => waiting > Math.max(1, q.phases[p].rate);

// The one number a box shows at a moment: on the board, and in the table.
export function reading(n: NodeRun, p: number, waiting = 0): Cell {
  const b = n.phases[p];
  if (b.down) return { text: "down", tone: "bad" };
  if (!traffic(n, p)) return { text: "no traffic", tone: "ok" };
  if (n.queue) return piledUp(n.queue, waiting, p) ? { text: `${count(waiting)} waiting`, tone: n.queue.holds ? "warn" : "bad" } : { text: "keeps up", tone: "ok" };
  if (b.busy === undefined) return { text: `${per(total(b.arrived))}/s`, tone: "ok" };
  if (b.busy < NEAR) {
    if (n.cache) return { text: `${pct(n.cache.hitRate)} hits`, tone: "ok" };
    if (b.refused) return { text: `${per(b.refused)}/s refused`, tone: "warn" };
  }
  return { text: `${pct(busyOf(b))} busy`, tone: busyTone(busyOf(b)) };
}

// What happens, named after the fact so any name fits: "Down from 25 s to 45 s: Click store."
function happening(run: DesignRun, during: number, before: number | undefined, span: string, labelOf: Label): string {
  const phase = run.phases[during];
  const instances = (id: string) => run.nodes.find((n) => n.id === id)?.phases[0].perInstance?.length ?? 1;
  const parts = [
    ...(phase.down.length ? [`down ${span}: ${list(phase.down.map(labelOf))}`] : []),
    ...Object.entries(phase.dead).map(([id, k]) => `${k} of ${instances(id)} down ${span}: ${labelOf(id)}`),
    ...Object.entries(phase.slow).map(([id, f]) => `${Math.round(f * 10) / 10}× slower ${span}: ${labelOf(id)}`),
  ];
  if (parts.length) return parts.map((x) => `${x[0].toUpperCase()}${x.slice(1)}.`).join(" ");
  if (before === undefined) return `Most traffic ${span}: ${per(phase.rps)} requests a second.`;
  return `Traffic goes from ${per(run.phases[before].rps)} to ${per(phase.rps)} requests a second by ${secs(phase.from)}.`;
}

// The second after its worst when a queue is back to nothing waiting, if it gets there.
function clearedAt(q: QueueRun, phases: Phase[]): number | null {
  for (let s = q.lag.indexOf(q.peak) + 1; s < q.lag.length; s++) if (!piledUp(q, q.lag[s], Math.max(0, phases.findIndex((p) => s < p.to)))) return s;
  return null;
}

function queueStory(q: QueueRun, run: DesignRun): string {
  const cleared = clearedAt(q, run.phases);
  if (cleared !== null) return `up to ${count(q.peak)} messages wait, and all are done by ${secs(cleared)}`;
  // A surge the queue takes in and works off later, within the wait the test allows.
  if (q.clearS === null && q.holds && q.allowedS !== undefined) return `${count(q.finalLag)} messages are waiting when the test ends: about ${secs(Math.max(1, Math.round(q.finalLag / Math.max(1e-9, q.phases.at(-1)!.drain))))} of work once no more arrive, and this test allows a wait of ${secs(q.allowedS)}`;
  if (q.clearS === null) return `${count(q.finalLag)} messages are waiting when the test ends, and more keep piling up`;
  return `up to ${count(q.peak)} messages wait. ${count(q.finalLag)} still do when the test ends, about ${secs(Math.max(1, Math.round(q.clearS)))} more work`;
}

// Which setting on the board sets a queue's speed.
function queueKnob(graph: DesignGraph, n: NodeRun, q: QueueRun, p: number, labelOf: Label): string {
  const by = q.phases[p].by;
  if (by === "hand") return `Its speed comes from how many messages are in hand at once: ${q.inHand}. "Consumers" on the board changes that.`;
  if (by === "broker") return `Its speed comes from the queue itself${q.partitions ? `, which has ${q.partitions} ${q.partitions > 1 ? "partitions" : "partition"}` : ""}.`;
  // Partitions matter where they keep some of the boxes that read the queue idle.
  const reader = graph.edges.some((e) => e.from === n.id && e.to === by.nodeId);
  const capped = q.partitions !== undefined && reader && q.boxes >= q.partitions;
  return `Its speed comes from what ${labelOf(by.nodeId)} can do${capped ? `, with one box reading each of ${q.partitions} partitions` : ""}.`;
}

export function storyOf(run: DesignRun, graph: DesignGraph, labelOf: Label = (id) => run.nodes.find((n) => n.id === id)?.label ?? id): Story {
  const { before, during, after } = run.moments;
  const nodes = run.nodes.filter((n) => n.type !== "client").map((n) => ({ ...n, label: labelOf(n.id) }));
  const idle = nodes.filter((n) => n.phases.every((_, p) => !traffic(n, p)));
  const live = nodes.filter((n) => !idle.includes(n));
  const now = run.phases[during];
  const eventful = run.phases.length > 1;
  // The event runs from its first moment to the last one that is the same event.
  const last = changed(now) ? run.phases.findLastIndex(changed) : during;
  const event = eventful ? { title: happening(run, during, before, `from ${secs(now.from)} to ${secs(run.phases[last].to)}`, labelOf), from: now.from, to: run.phases[last].to } : undefined;

  const shown = eventful ? [before, during, after].filter((p): p is number => p !== undefined) : [during];
  // A backlog is read at its worst during the event, and as it ends before and after.
  const waits = (n: NodeRun, p: number) => (!n.queue ? 0 : p === during ? Math.max(...n.queue.lag.slice(Math.floor(now.from), Math.ceil(run.phases[last].to) + 1)) : waitingAt(n.queue, run.phases[p].to));

  const rows = live.map((n): Row => {
    const b = n.phases[during];
    const was = before === undefined ? undefined : n.phases[before];
    const replay = shown.map((p) => reading(n, p, waits(n, p)));
    const model = eventful ? undefined : modelCell(run, n);
    const cells = model ? [model, ...replay] : replay;
    const row = (line: string, tone: Tone, notable: boolean, knob?: string): Row => ({ id: n.id, label: n.label, cells, line, tone, notable: notable || tone !== "ok", ...(knob ? { knob } : {}) });

    if (b.down) {
      const behind = list(missesTo(graph, n.id).map(labelOf));
      const keeps = nodes.filter((q) => q.queue?.phases[during].held);
      const fails = Object.values(now.outcome.failed).some((x) => x >= FEW);
      const line =
        n.cache && !fails && behind ? `Its reads go to ${behind} instead.`
        : !fails && b.failed ? `Callers go on without it${keeps.length ? `, and its queued work waits in ${list(keeps.map((q) => q.label))}` : ""}.`
        : keeps.length ? `${b.failed ? `${per(b.failed)} requests a second fail there. The rest of its` : "Its"} work waits in ${list(keeps.map((q) => q.label))} until it is back.`
        : `${per(b.failed)} requests a second fail there.`;
      return row(line, "bad", true);
    }
    if (n.queue) {
      const q = n.queue;
      const waited = piledUp(q, q.peak, during);
      const { rate, drain, held } = q.phases[during];
      if (q.growing && !held) return row(`${per(rate)} messages arrive a second and ${per(drain)} are finished, so ${queueStory(q, run)}.`, q.holds ? "warn" : "bad", true, queueKnob(graph, n, q, during, labelOf));
      if (waited) return row(`${held ? "It keeps what can't be delivered" : `${per(rate)} messages arrive a second and ${per(drain)} are finished`}: ${queueStory(q, run)}.`, q.holds ? "warn" : "bad", true, clearedAt(q, run.phases) === null ? queueKnob(graph, n, q, shown.at(-1)!, labelOf) : undefined);
      return row(`${per(rate)} messages arrive a second, and ${per(drain)} could be finished.`, "ok", false);
    }
    const u = busyOf(b);
    const room = b.capacity ? `${took(b.arrived)}, ${pct(b.busy!)} of what it can serve` : took(b.arrived);
    const each = spread(b.perInstance);
    const knob = "What it can serve comes from its size on the board: more copies, or a faster kind.";
    if (u > OVER) return row(`${took(b.arrived)} arrive and it can serve ${per(b.capacity!)}.`, "bad", true, knob);
    if (n.cache) {
      const c = n.cache;
      const x = (1 - c.hitRate) / Math.max(0.001, 1 - c.modelHitRate); // reads behind it, against the model's
      const short = c.basis !== "rate" && c.hitRate + 0.05 < c.modelHitRate;
      const behind = list(missesTo(graph, n.id).map(labelOf));
      const line = short
        ? `It answers ${pct(c.hitRate)} of reads, not the ${pct(c.modelHitRate)} the model assumes${behind ? `, so ${x.toFixed(1)}× as many reads reach ${behind}` : ""}.`
        : c.basis === "rate" ? `It answers ${pct(c.hitRate)} of reads, on keys picked to match the model.` : `It answers ${pct(c.hitRate)} of reads, as the model assumes.`;
      return row(line, short ? "warn" : busyTone(u), short, short ? `It holds ${count(c.capacity)} of ${count(c.keyspace)} keys. "Holds (keys)" on the board changes that.` : undefined);
    }
    if (b.refused / Math.max(1e-9, traffic(n, during)) >= FEW && n.limit) return row(`It turns away ${per(b.refused)} of ${per(total(b.arrived))} requests a second, over its limit of ${per(n.limit.rps)}${n.limit.perClient ? " for each caller" : ""}.`, "warn", true, "Its limit on the board sets how many get through.");
    const differs = !eventful && b.busy !== undefined && Math.abs(b.busy - (run.expected[n.id] ?? b.busy)) >= 0.1;
    const moved = was !== undefined && Math.abs(u - busyOf(was)) >= 0.25;
    const arrives = moved && was ? `It goes from ${pct(busyOf(was))} to ${pct(u)} busy, with ${took(b.arrived)}${each}.` : `${room[0].toUpperCase()}${room.slice(1)}${each}.`;
    return row(arrives, busyTone(u), differs || moved);
  });

  const worst = { bad: 0, warn: 1, ok: 2 };
  // Worst first; among equals, what the event changed before what was like that all along.
  const still = (r: Row) => r.cells.every((c) => c.text === r.cells[0].text);
  rows.sort((a, b) => worst[a.tone] - worst[b.tone] || Number(b.notable) - Number(a.notable) || Number(still(a)) - Number(still(b)));
  const columns = eventful ? shown.map((p) => (p === during ? "During" : p === before ? "Before" : "After")) : ["Model assumed", "Replay measured"];
  return { ...verdict(run, live, during, event), ...(event ? { event } : {}), columns, rows, idle: idle.map((n) => n.label) };
}

function modelCell(run: DesignRun, n: NodeRun): Cell {
  const u = run.expected[n.id];
  const text = n.cache ? `${pct(n.cache.modelHitRate)} hits` : u === undefined ? "not run" : n.queue ? (u > OVER ? "falls behind" : "keeps up") : n.limit ? `limit of ${per(n.limit.rps)}/s` : `${pct(u)} busy`;
  return { text, tone: "ok" };
}

// Round robin makes the instances alike, so they are listed only where something set them apart.
function spread(each: number[] | undefined): string {
  if (!each || each.length < 2) return "";
  const up = each.filter((x) => x > 0);
  if (Math.max(...up) - Math.min(...up) > 0.05 * Math.max(...up)) return `: ${each.map(per).join(" / ")} on each instance`;
  return up.length === each.length ? `, about ${per(up[0])} on each of ${each.length}` : `, about ${per(up[0])} on each of the ${up.length} still up`;
}

function verdict(run: DesignRun, live: NodeRun[], during: number, event: Story["event"]): Pick<Story, "tone" | "head" | "text"> {
  const { outcome } = run.phases[during];
  const lead = event ? `${event.title} ` : "";
  const say = (head: Story["head"], text: string) => ({ head, tone: head === "Holds" ? ("ok" as const) : head === "Partly holds" ? ("warn" as const) : ("bad" as const), text: `${lead}${text}` });
  if (run.stranded.length) return say("Doesn't hold", `Nothing on the board serves ${list(run.stranded.map(opName))}, so every one of those requests fails.`);

  const over = live.filter((n) => !n.queue && (n.phases[during].busy ?? 0) > OVER).sort((a, b) => b.phases[during].busy! - a.phases[during].busy!);
  const behind = live.filter((n) => n.queue && !n.queue.holds);
  const overText = () => `${over[0].label}: ${per(total(over[0].phases[during].arrived))} requests a second arrive and it can serve ${per(over[0].phases[during].capacity!)}.${over.length > 1 ? ` Also over: ${list(over.slice(1).map((n) => n.label))}.` : ""}`;
  const behindText = () => {
    const q = behind[0].queue!;
    const { rate, drain, held } = q.phases[during];
    const allows = q.allowedS === undefined ? "" : ` This test allows a wait of ${secs(q.allowedS)}.`;
    if (held || !q.growing) return `${behind[0].label} keeps messages waiting too long: ${queueStory(q, run)}.${allows}`;
    return `${behind[0].label}: ${per(rate)} messages arrive a second and ${per(drain)} are finished, so it falls further and further behind.${allows}`;
  };

  const broken = Object.entries(outcome.failed).filter(([, x]) => x >= FEW && x > 0).sort((a, b) => b[1] - a[1]);
  if (broken.length) {
    const words = broken.map(([op, x]) => `${x > 0.99 ? "every" : pct(x)}${x > 0.99 ? "" : " of"} ${opName(op)} ${x > 0.99 ? "request fails" : "requests fail"}`);
    const others = Object.keys(outcome.failed).length - broken.length;
    const text = `${list(words)}`;
    return say(others && !over.length && !behind.length ? "Partly holds" : "Doesn't hold", `${text[0].toUpperCase()}${text.slice(1)}${others ? ", and the rest still work" : ""}.${over.length ? ` ${overText()}` : ""}`);
  }
  if (over.length) return say("Doesn't hold", overText());
  if (behind.length) return say("Doesn't hold", behindText());

  const near = live.filter((n) => n.phases[during].busy !== undefined).sort((a, b) => b.phases[during].busy! - a.phases[during].busy!)[0];
  const closest = near ? `Closest to full: ${near.label}, ${pct(near.phases[during].busy!)}.` : "";
  const refused = outcome.refusedAll >= FEW ? `${pct(outcome.refusedAll)} of requests are turned away, by ${list(live.filter((n) => n.phases[during].refused > 0).map((n) => n.label))}. ` : "";
  const kept = live.filter((n) => n.queue && piledUp(n.queue, n.queue.peak, during));
  const keeps = kept.map((n) => `In ${n.label}, ${queueStory(n.queue!, run)}.`).join(" ");
  return say("Holds", [event && !refused ? "Nothing fails." : "", refused.trim(), keeps, closest].filter(Boolean).join(" "));
}
