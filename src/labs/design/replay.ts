// The "Run for real" replay on the learner's own board: a frame at time t (0 to 1) built from a
// DesignRun. Request dots ride each edge at its measured rate, and every box shows one number: how busy it
// is, a cache's hits, a queue's backlog, a limiter's refusals.
import type { DesignGraph } from "@/src/contracts";
import { frameAndPlace, measureEntityCard } from "@/src/scene/labels";
import type { Entity, Flag, Link, LinkStyle, View } from "@/src/scene/types";
import { layout } from "@/src/scenario/breakScene";
import { phaseAt } from "./phases";
import { waitingAt, type DesignRun } from "./run";
import { reading, type Story } from "./story";

const QUEUE_SLOTS = 5; // the scene kit's queue block (src/scene/primitives/entity.tsx)

export function designFrame(graph: DesignGraph, run: DesignRun, t: number): View {
  const at = t * run.durationS;
  const p = phaseAt(run.phases, at);
  const phase = run.phases[p];
  const byId = new Map(run.nodes.map((n) => [n.id, n]));
  const util: Record<string, number> = {};
  const tags: Record<string, string> = {};
  const flags: Flag[] = [];
  const held: Record<string, number> = {};
  const queueFill: Record<string, number> = {};
  const catchingUp = new Set<string>();
  const shown = new Set(graph.nodes.map((n) => n.id));
  for (const n of run.nodes) {
    if (n.type === "client" || !shown.has(n.id)) continue;
    const waiting = n.queue ? waitingAt(n.queue, at) : 0;
    const r = reading(n, p, waiting);
    if (n.phases[p].down) {
      flags.push({ at: n.id, text: "down", level: "bad" });
      continue;
    }
    if (n.queue) {
      const q = n.queue;
      const piled = waiting > Math.max(1, q.phases[p].rate);
      queueFill[n.id] = piled ? Math.max(1, Math.round((waiting / q.peak) * QUEUE_SLOTS)) : 0;
      if (piled && !q.phases[p].held) catchingUp.add(n.id);
      tags[n.id] = r.text;
    } else if (/ busy$/.test(r.text)) {
      util[n.id] = n.phases[p].busy!;
      if (util[n.id] > 1) held[n.id] = Math.min(8, Math.ceil((util[n.id] - 1) * 10) + 1);
    } else tags[n.id] = r.text;
  }
  // A box behind a queue that is working through its backlog is as busy as that makes it, until it is done.
  if (catchingUp.size) for (const n of run.nodes) if (util[n.id] !== undefined && n.phases[p].catching) util[n.id] = n.phases[p].catching!;
  const links: Record<string, LinkStyle> = {};
  const flows: View["flows"] = [];
  const down = phase.down.filter((id) => shown.has(id));
  for (const e of graph.edges) {
    const cut = down.includes(e.from) || down.includes(e.to);
    const rate = phase.edges[e.id] ?? 0;
    links[e.id] = cut ? "cut" : rate > 0 ? (e.async ? "async" : "active") : "idle";
    if (cut || rate <= 0) continue;
    const to = byId.get(e.to);
    const a = to?.phases[p].arrived;
    flows.push({ link: e.id, op: (util[e.to] ?? 0) > 1.005 ? "fail" : a?.writes && !a.reads ? "write" : "read", perSecond: rate, quiet: true });
    // A cache's hits come straight back along the edge that asked: the lit replies.
    if (to?.cache) flows.push({ link: e.id, op: "reply", perSecond: rate * to.cache.hitRate, quiet: true });
  }
  return { show: graph.nodes.map((n) => n.id), ghost: [], down, links, flows, util, flags, held, queueFill, tags };
}

// The board for the replay: requests run left to right on a wide stage and top to bottom on a tall one, so
// the boxes spread over it instead of along one diagonal. `rows`: the most boxes side by side.
export function boardScene(graph: DesignGraph, labelOf: (id: string) => string, tall: boolean, [along, across]: readonly [number, number] = tall ? [5.5, 4.5] : [4.5, 5.5]): { entities: Entity[]; links: Link[]; depth: number; rows: number } {
  const base = layout(graph, labelOf);
  const depthOf = new Map(base.entities.map((e) => [e.id, e.at[0] / 6]));
  const depth = Math.max(0, ...depthOf.values()) + 1;
  const rowOf = new Map<string, number>();
  let rows = 1;
  for (let d = 0; d < depth; d++) {
    const here = base.entities.filter((e) => depthOf.get(e.id) === d);
    // Each box sits near the ones that call it, so fewer arrows cross.
    const pull = (id: string) => {
      const from = graph.edges.filter((e) => e.to === id && rowOf.has(e.from)).map((e) => rowOf.get(e.from)!);
      return from.length ? from.reduce((a, b) => a + b, 0) / from.length : 0;
    };
    const sorted = here.map((e, i) => ({ e, i, at: pull(e.id) })).sort((a, b) => a.at - b.at || a.i - b.i);
    sorted.forEach(({ e }, i) => rowOf.set(e.id, i - (sorted.length - 1) / 2));
    rows = Math.max(rows, here.length);
  }
  const entities = base.entities.map((e): Entity => {
    const d = depthOf.get(e.id)! * along;
    const r = rowOf.get(e.id)! * across;
    return { ...e, at: tall ? [d + r, d - r] : [d + r, r - d] };
  });
  // A step to the next box along runs straight; anything longer bends round what is between.
  const links = base.links.map((l): Link => (depthOf.get(l.to)! - depthOf.get(l.from)! === 1 ? { ...l, bend: "direct" } : l));
  return { entities, links, depth, rows };
}

// What a phone draws, since eleven named boxes do not fit one: the boxes worth a look, or the one closest
// to full, and the way requests reach them.
export function pathTo(graph: DesignGraph, ids: string[]): DesignGraph {
  const from = new Map<string, string | null>(graph.nodes.filter((n) => n.type === "client").map((n) => [n.id, null]));
  for (const [id] of from) for (const e of graph.edges) if (e.from === id && !from.has(e.to)) from.set(e.to, id);
  const keep = new Set<string>();
  for (const id of ids) for (let at: string | null | undefined = id; at && !keep.has(at); at = from.get(at)) keep.add(at);
  return { ...graph, nodes: graph.nodes.filter((n) => keep.has(n.id)), edges: graph.edges.filter((e) => keep.has(e.from) && keep.has(e.to)) };
}

const SPACING = { wide: [[4.5, 5.5], [4, 6.5], [5, 4.5], [4.5, 7], [4.5, -5.5], [4, -6.5]], tall: [[5.5, 4.5], [7, 4.5], [7, 5.5], [8, 4], [6, 7], [5.5, -4.5], [7, -5.5]] } as const;

// The stage, at the spacing (a minus turns the rows over) that names the most boxes, those worth a look first.
export function stageFor(graph: DesignGraph, run: DesignRun, story: Story, labelOf: (id: string) => string, tall: boolean) {
  const worth = new Map(story.rows.map((r) => [r.id, r.tone === "bad" ? 3 : r.notable ? 2 : 1]));
  const near = [...run.nodes].sort((a, b) => (b.phases[run.moments.during].busy ?? 0) - (a.phases[run.moments.during].busy ?? 0))[0];
  const notable = story.rows.filter((r) => r.notable).map((r) => r.id);
  const shown = tall ? pathTo(graph, notable.length ? notable : near ? [near.id] : graph.nodes.map((n) => n.id)) : graph;
  const tries = SPACING[tall ? "tall" : "wide"].map((spacing) => {
    const s = boardScene(shown, labelOf, tall, spacing);
    const entities = s.entities.map((e): Entity => ({ ...e, priority: worth.get(e.id) ?? 0 }));
    const height = tall ? Math.min(600, 110 + s.depth * 100) : Math.min(480, 130 + s.rows * 100);
    const placeFor = widestFrame(shown, run, entities);
    // Judged at the dialog's width on a 390 px phone and a laptop; the scene places them again at its real one.
    const { placed } = frameAndPlace({ entities, links: s.links, view: placeFor, focus: placeFor.show, stage: { w: tall ? 332 : 1088, h: height }, blocksFirst: true });
    const lost = placed.unplaced.reduce((t, id) => t + 10 ** (worth.get(id) ?? 0), 0);
    return { entities, links: s.links, height, placeFor, lost };
  });
  return { graph: shown, ...tries.reduce((a, b) => (b.lost < a.lost ? b : a)) };
}

// What the labels are placed for: each box with the widest text it shows at any point of the run.
export function widestFrame(graph: DesignGraph, run: DesignRun, entities: Entity[]): View {
  const byId = new Map(entities.map((e) => [e.id, e]));
  const steps = Math.ceil(run.durationS);
  const frames = Array.from({ length: steps + 1 }, (_, i) => designFrame(graph, run, i / steps));
  const out: View = { ...frames[0], util: {}, tags: {}, flags: [], held: {}, down: [], flows: [] };
  for (const id of out.show) {
    let best = -1;
    for (const f of frames) {
      const { w, h } = measureEntityCard(byId.get(id)!, f);
      out.held[id] = Math.max(out.held[id] ?? 0, f.held[id] ?? 0);
      if (w * h <= best) continue;
      best = w * h;
      out.flags = [...out.flags.filter((x) => x.at !== id), ...f.flags.filter((x) => x.at === id)];
      if (f.util[id] === undefined) delete out.util[id];
      else out.util[id] = f.util[id];
      if (f.tags[id] === undefined) delete out.tags[id];
      else out.tags[id] = f.tags[id];
    }
  }
  return out;
}
