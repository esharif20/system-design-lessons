// What a box can take and how fast a queue drains, for Run for real. Both start from the simulator's own
// resolved boxes (src/sim/model.ts), so the replay and the model cannot disagree about a box's speed,
// its copies, or how many of a pool's boxes a Kafka queue can reach.
import { classShares, groupsFor, missProbability, runProbability, type Model, type ResolvedEdge, type ResolvedNode } from "@/src/sim/model";

export type Change = { slow: number; alive: number }; // a fault on a box: its work takes `slow` times as long; the share of it still up
export type Arrow = { reads: number; writes: number; edge?: ResolvedEdge };

// How busy the busiest part of a box is, 1 being full: each unit class's work a second over its slots.
export function busy(n: ResolvedNode, arrows: Arrow[], change: Change = { slow: 1, alive: 1 }): number {
  if (!n.classes.length) return 0;
  const load = n.classes.map((c, i) => {
    let ms = 0;
    for (const a of arrows) {
      const [r, w] = a.edge?.boxes ? [classShares(n, a.edge.boxes)[i], classShares(n, a.edge.boxes)[i]] : [c.readShare, c.writeShare];
      ms += a.reads * r * n.readMs + a.writes * w * n.writeMs;
    }
    return (ms * change.slow) / (c.count * n.servers * 1000);
  });
  const top = Math.max(...load);
  return top === 0 ? 0 : change.alive > 0 ? top / change.alive : Infinity;
}

export type Drain = {
  perSecond: number; // messages it can finish
  boxes: number; // boxes that take messages: one Kafka partition is read by one of them
  by: "hand" | "broker" | { nodeId: string }; // what sets that rate
};

type Op = { name: string; kind: "read" | "write"; share: number }; // share of this queue's messages

// How fast a queue's messages are finished. `consumers` is how many are in hand at once, each held for
// its whole call; the boxes they go to have slots of their own, and other work to do: `othersOn` is how
// busy that keeps a box. Requests keep coming whatever happens, so they take their part first; only so many
// messages are in hand, so queues share what is left, by what each asks for.
export function drainOf(model: Model, queueId: string, ops: Op[], rate: number, othersOn: (id: string) => { direct: number; queued: number }, changeOf: (id: string) => Change): Drain {
  const q = model.nodes.get(queueId)!;
  const calls = new Map<string, Arrow[]>();
  const held = (id: string, op: Op, chance: number, depth: number): number => {
    const groups = groupsFor(model, id, op.name);
    const byId = new Map(groups.flat().map((e) => [e.id, e]));
    const taken = new Set(byId.keys());
    let ms = 0;
    const isDown = (e?: ResolvedEdge) => !!e && changeOf(e.to).alive === 0;
    for (const group of depth > 16 ? [] : groups) {
      let slowest = 0;
      for (const e of group) {
        // Messages for a box that is down are held back, not worked on; with a cache down, its lookups all miss.
        if (e.async || isDown(e)) continue;
        const p = e.missOf && isDown(byId.get(e.missOf)) ? 1 : runProbability(model, e, taken, op.kind, byId);
        const to = model.nodes.get(e.to)!;
        const n = chance * p * e.fanout;
        if (n <= 0) continue;
        calls.set(e.to, [...(calls.get(e.to) ?? []), { reads: op.kind === "read" ? n * rate : 0, writes: op.kind === "write" ? n * rate : 0, edge: e }]);
        const own = (op.kind === "read" ? to.readMs : to.writeMs) * changeOf(e.to).slow;
        const on = to.type === "cache" || to.type === "cdn" ? missProbability(model, e.to, op.kind, 1) : 1;
        const behind = to.type === "queue" ? 0 : held(e.to, op, n * on, depth + 1) * on;
        slowest = Math.max(slowest, p * (e.rttMs + own + behind));
      }
      ms += slowest;
    }
    return ms;
  };
  const ms = ops.reduce((t, o) => t + o.share * held(queueId, o, o.share, 0), 0);
  const limits: { perSecond: number; by: Drain["by"] }[] = [{ perSecond: ms > 0 ? (q.consumers * 1000) / ms : Infinity, by: "hand" }];
  const own = othersOn(queueId).direct;
  if (own > 0) limits.push({ perSecond: rate / own, by: "broker" });
  for (const [id, arrows] of calls) {
    const mine = busy(model.nodes.get(id)!, arrows, changeOf(id));
    if (mine <= 0) continue;
    const { direct, queued } = othersOn(id);
    const left = Math.max(0.01, 1 - direct);
    limits.push({ perSecond: mine === Infinity ? 0 : (rate * Math.max(left - queued, (left * mine) / (mine + queued))) / mine, by: { nodeId: id } });
  }
  const pools = (model.out.get(queueId) ?? []).map((e) => e.boxes?.count ?? model.nodes.get(e.to)!.units);
  return { ...limits.reduce((a, b) => (b.perSecond < a.perSecond ? b : a)), boxes: Math.max(1, ...pools) };
}
