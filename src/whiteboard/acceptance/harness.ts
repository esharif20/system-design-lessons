// GH-98: one drawing, through every stage a learner's board goes through before a run, compared at
// each stage with what the learner meant. The reader's suggestions are accepted or rejected the way a
// learner who knows their intent would (one tap each), the board is converted by the function every
// entry point calls, and both graphs are simulated on the scenario's own test cases.
import { DesignGraph, PROFILES, type GraphEdge, type GraphNode, type SimResult, type TestCase } from "@/src/contracts";
import { leftOut } from "@/src/labs/design/leftOut";
import { runForReal } from "@/src/labs/design/run";
import { RUN_REQUESTS } from "@/src/problems/feedback";
import { boardToGraph } from "@/src/scenario/board";
import { simulate } from "@/src/sim";
import { canvasToGraph } from "../toGraph";
import { keyOf } from "../read/candidates";
import { accept, isComponent, readCount, scene, suggest, type El, type Op, type Scene, type Suggestion } from "../read/suggest";
import type { ComponentType } from "@/src/contracts";
import type { Drawing, Intent } from "./intent";
import { aiSuggestions, labelItems, withAi, type LabelAnswer, type LabelReply, type LabelRequest } from "../read/ai";
import { norm } from "../read/unresolved";

// A stand-in for /api/labels (GH-99): tests pass a mocked model, never a real one.
export type LabelModel = (req: LabelRequest) => LabelReply;

// The reader's cards, with the label model's when one is given: asked once per label, like the page.
function cardsFor(els: readonly El[], ops: readonly Op[], model?: LabelModel, cache: Map<string, LabelAnswer> = new Map(), rejected: ReadonlySet<string> = new Set()): Suggestion[] {
  const rules = suggest(els, { ops });
  if (!model) return rules;
  const ask = labelItems(els).items.filter((i) => !cache.has(norm(i.label)));
  if (ask.length) for (const a of model({ items: ask }).answers) cache.set(norm(a.label), a);
  return withAi(rules, aiSuggestions(els, cache, rules), rejected);
}

export type Stage = "draw→scene" | "scene→reader" | "accept→graph" | "graph→sim" | "sim→engines";

// ---- ids --------------------------------------------------------------------------------------------

const sdmOf = (e: El | undefined) => e?.customData?.sdm as Record<string, unknown> | undefined;

// The element an id stands for: a bound label stands for its shape, an outline or kit mark for its
// component's main shape. Intent ids and bindings are both read through this, so a learner who
// pointed at a kit component's outline and one who pointed at its shape mean the same thing.
// same: ids the intent says are one thing (a node and the copies drawn to mean more of it).
export function canonOf(s: Scene, same: ReadonlyMap<string, string> = new Map()): (id: string) => string {
  const bySdmId = new Map<string, string>();
  for (const e of s.live) if (e.type !== "arrow" && isComponent(e)) bySdmId.set(String(sdmOf(e)!.id ?? e.id), e.id);
  return function canon(id: string): string {
    if (same.has(id)) return same.get(id)!;
    const e = s.byId.get(id);
    if (!e) return id;
    if (s.owner.has(id)) return s.owner.get(id)!;
    if (e.type === "text" && e.containerId) return canon(e.containerId);
    const part = (e.customData?.sdmPart as { of?: string } | undefined)?.of;
    if (part && bySdmId.has(part)) return bySdmId.get(part)!;
    return id;
  };
}

// Graph node id -> the element it came from, so the read graph can be named by element ids.
function elementOfNode(s: Scene): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of s.live) if (e.type !== "arrow" && isComponent(e)) out.set(String(sdmOf(e)!.id ?? e.id), e.id);
  return out;
}

// Both graphs named the same way: nodes by element id, edges by their ends (and a count when an
// arrow is drawn twice), labels dropped. Identical meaning gives an identical graph.
// An edge listing no operation, or every one, carries every request: both are written as no list.
export function canonical(g: DesignGraph, nodeName: (id: string) => string = (id) => id, allOps: readonly string[] = []): DesignGraph {
  const every = (ops?: string[]) => !ops || ops.length === 0 || (allOps.length > 0 && allOps.every((o) => ops.includes(o)));
  const nodes = g.nodes.map((n) => ({ ...n, id: nodeName(n.id), label: undefined })).sort((a, b) => (a.id < b.id ? -1 : 1));
  const named = g.edges.map((e) => {
    const { ops, ...rest } = e;
    return { ...rest, from: nodeName(e.from), to: nodeName(e.to), ...(every(ops) ? {} : { ops: [...ops!].sort() }) } as GraphEdge;
  });
  const sortKey = (e: GraphEdge) => `${e.from}>${e.to}|${(e.ops ?? []).join(",")}|${e.async}|${e.order}`;
  named.sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0));
  const count = new Map<string, number>();
  const rename = new Map<string, string>();
  for (const e of named) {
    const base = `${e.from}>${e.to}`;
    const k = count.get(base) ?? 0;
    count.set(base, k + 1);
    rename.set(e.id, k ? `${base}#${k}` : base);
  }
  const edges = named.map((e) => ({ ...e, id: rename.get(e.id)!, ...(e.missOf ? { missOf: rename.get(e.missOf) ?? e.missOf } : {}) }));
  return { version: 1, nodes, edges };
}

// ---- the intended graph -------------------------------------------------------------------------------

// What the learner meant, as a board of palette components with the same converter applied, so the
// converter's own rules (cache-aside after a cache call) hold on both sides. A profile left out of
// the intent means "whichever": the read board's own profile is used, else the type's first.
export function intendedGraph(intent: Intent, canon: (id: string) => string, profileHint: ReadonlyMap<string, GraphNode> = new Map(), allOps: readonly string[] = []): { graph: DesignGraph; warnings: string[] } {
  const els: El[] = [];
  for (const n of intent.nodes) {
    const id = canon(n.elementId);
    const hint = profileHint.get(id);
    const profile = n.profile ?? (hint?.type === n.type ? hint.profile : PROFILES[n.type][0]);
    els.push({ id, type: "rectangle", customData: { sdm: { id, type: n.type, profile, params: n.params } } });
  }
  intent.edges.forEach((e, i) => {
    const { from, to, ops, ...rest } = e;
    els.push({ id: `intent-edge-${i}`, type: "arrow", startBinding: { elementId: canon(from) }, endBinding: { elementId: canon(to) }, customData: { sdm: { id: `intent-edge-${i}`, ...rest, ...(ops?.length ? { ops } : {}) } } });
  });
  const r = canvasToGraph(els);
  return { graph: canonical(r.graph, undefined, allOps), warnings: r.warnings };
}

// ---- what the drawing states ----------------------------------------------------------------------

// Capacity counts only where the drawing states it: a param set on a palette component, or a count
// on the box's label ("App x4"). The rest of the intent's params are what the learner had in mind but
// never put on the board, so no reader could recover them; they are reported, not expected.
type Unstated = { elementId: string; param: string; value: number; ops?: string[] };
export function statedOnly(intent: Intent, s: Scene, canon: (id: string) => string): { intent: Intent; unstated: Unstated[] } {
  const texts = new Map<string, string[]>();
  for (const [id, t] of s.textOf) texts.set(canon(id), [...(texts.get(canon(id)) ?? []), t]);
  const unstated: Unstated[] = [];
  const nodes = intent.nodes.map((n) => {
    const id = canon(n.elementId);
    const sdmParams = (sdmOf(s.byId.get(id))?.params as Record<string, number> | undefined) ?? {};
    const sdmLabel = sdmOf(s.byId.get(id))?.label as string | undefined;
    const counted = [...(texts.get(id) ?? []), ...(sdmLabel ? [sdmLabel] : [])].map((t) => readCount(t, n.type as ComponentType)).filter((c) => c !== null);
    const params: Record<string, number> = {};
    for (const [k, v] of Object.entries(n.params)) {
      const copies = n.copies?.length ? n.copies.length + 1 : 0;
      if (k in sdmParams || counted.some((c) => c!.param === k && c!.n === v) || copies === v) params[k] = v;
      else unstated.push({ elementId: id, param: k, value: v });
    }
    return { ...n, params };
  });
  // The same for routing: an arrow says which operations it carries only through its label (or ops
  // set on a palette arrow). Ops on an unlabelled arrow are the learner's thought, not the drawing.
  const ends = (a: El) => [a.startBinding, a.endBinding].map((b) => (b && s.byId.has(b.elementId) ? canon(b.elementId) : undefined));
  const arrows = s.live.filter((a) => a.type === "arrow" || a.type === "line");
  const edges = intent.edges.map((e) => {
    if (!e.ops?.length) return e;
    const [f, t] = [canon(e.from), canon(e.to)];
    const drawn = arrows.filter((a) => {
      const [x, y] = ends(a);
      return (x === f || x === t || y === f || y === t) && [x, y].every((v) => v === undefined || v === f || v === t);
    });
    if (drawn.some((a) => s.textOf.has(a.id) || (sdmOf(a)?.ops as string[] | undefined)?.length)) return e;
    unstated.push({ elementId: `${f}>${t}`, param: "ops", value: NaN, ops: e.ops });
    const { ops: _o, ...rest } = e;
    void _o;
    return rest;
  });
  return { intent: { ...intent, nodes, edges }, unstated };
}

// ---- accepting by intent ----------------------------------------------------------------------------------

export type Judged = { suggestion: Suggestion; right: boolean; round: number };

const bindingEnd = (s: Scene, canon: (id: string) => string, a: El, end: "start" | "end") => {
  const b = end === "start" ? a.startBinding : a.endBinding;
  return b && s.byId.has(b.elementId) ? canon(b.elementId) : undefined;
};

// Whether a learner who meant `intended` would tap this card.
export function judge(sug: Suggestion, els: readonly El[], intended: DesignGraph, ignore: ReadonlySet<string>, canonFor: (s: Scene) => (id: string) => string, copies: ReadonlySet<string> = new Set()): boolean {
  const s = scene(els);
  const canon = canonFor(s);
  const node = new Map(intended.nodes.map((n) => [n.id, n]));
  const edges = (from?: string, to?: string) => intended.edges.filter((e) => (from === undefined || e.from === from) && (to === undefined || e.to === to));
  const touched = "elementId" in sug && sug.kind !== "bind" ? [canon(sug.elementId)] : [canon((sug as { arrowId: string }).arrowId), ...(sug.kind === "bind" ? [canon(sug.elementId)] : [])];
  // Leaving out a reply arrow the learner did not mean as a call is right; anything else on it is not.
  if (sug.kind === "drop" && ignore.has(canon(sug.arrowId))) return true;
  if (touched.some((id) => ignore.has(id))) return false;
  switch (sug.kind) {
    case "node":
      // Copies stand for one node: whichever the reader picks is right, a second one is not.
      if (copies.has(sug.elementId) || [...copies].some((c) => canon(c) === sug.elementId)) {
        const group = s.live.filter((e) => e.id !== sug.elementId && e.type !== "arrow" && (copies.has(e.id) || [...copies].some((c) => canon(c) === e.id)) && canon(e.id) === canon(sug.elementId));
        if (group.some((e) => isComponent(e))) return false;
      }
      return node.get(canon(sug.elementId))?.type === sug.type;
    case "params": {
      const n = node.get(canon(sug.elementId));
      return !!n && Object.entries(sug.params).every(([k, v]) => n.params[k] === v);
    }
    case "bind": {
      const a = s.byId.get(sug.arrowId);
      if (!a) return false;
      const target = canon(sug.elementId);
      const other = bindingEnd(s, canon, a, sug.end === "start" ? "end" : "start");
      return sug.end === "start" ? edges(target, other).length > 0 : edges(other, target).length > 0;
    }
    case "edge": {
      const a = s.byId.get(sug.arrowId);
      const from = a && bindingEnd(s, canon, a, "start");
      const to = a && bindingEnd(s, canon, a, "end");
      if (!from || !to) return false;
      const want = edges(from, to);
      return want.some((e) => {
        const p = sug.patch;
        if (p.ops && (!e.ops || [...p.ops].sort().join() !== e.ops.join())) return false;
        if (p.async !== undefined && p.async !== e.async) return false;
        if (p.order !== undefined && p.order !== e.order) return false;
        if (p.missOf !== undefined && !e.missOf) return false;
        return true;
      });
    }
    case "line":
      return edges(canon(sug.from), canon(sug.to)).length > 0;
    case "flip":
    case "drop": {
      const a = s.byId.get(sug.arrowId);
      const from = a && bindingEnd(s, canon, a, "start");
      const to = a && bindingEnd(s, canon, a, "end");
      if (!from || !to) return false;
      if (edges(from, to).length) return false;
      return sug.kind === "drop" || edges(to, from).length > 0;
    }
  }
}

// Offers, taps and the board after them. Accepting can unlock a card (a box becomes a component, so
// an arrow to it can now be attached), so the reader is asked again until it offers nothing new.
export function acceptByIntent(elements: readonly El[], intended: DesignGraph, ignore: ReadonlySet<string>, ops: readonly Op[], same: ReadonlyMap<string, string> = new Map(), model?: LabelModel): { elements: El[]; judged: Judged[] } {
  let cur = [...elements];
  const judged: Judged[] = [];
  const seen = new Set<string>();
  const cache = new Map<string, LabelAnswer>();
  for (let round = 0; round < 8; round++) {
    const fresh = cardsFor(cur, ops, model, cache, seen).filter((x) => !seen.has(keyOf(x)));
    if (!fresh.length) break;
    for (const x of fresh) {
      seen.add(keyOf(x));
      const right = judge(x, cur, intended, ignore, (sc) => canonOf(sc, same), new Set(same.keys()));
      judged.push({ suggestion: x, right, round });
      if (right) cur = accept(cur, [x]);
    }
  }
  return { elements: cur, judged };
}

// ---- structural diff -------------------------------------------------------------------------------

export type Diff = { missingNodes: string[]; extraNodes: string[]; nodeAttrs: string[]; missingEdges: string[]; extraEdges: string[]; edgeAttrs: string[] };
export const diffSize = (d: Diff) => Object.values(d).reduce((t, xs) => t + xs.length, 0);

const edgeAttrs = (e: GraphEdge) => JSON.stringify({ ops: e.ops ? [...e.ops].sort() : null, async: e.async, order: e.order, fanout: e.fanout, missOf: e.missOf ?? null });

export function diff(intended: DesignGraph, read: DesignGraph): Diff {
  const ni = new Map(intended.nodes.map((n) => [n.id, n]));
  const nr = new Map(read.nodes.map((n) => [n.id, n]));
  const ei = new Map(intended.edges.map((e) => [e.id, e]));
  const er = new Map(read.edges.map((e) => [e.id, e]));
  const params = (n: GraphNode) => JSON.stringify(Object.entries(n.params).sort());
  return {
    missingNodes: [...ni.keys()].filter((k) => !nr.has(k)),
    extraNodes: [...nr.keys()].filter((k) => !ni.has(k)),
    nodeAttrs: [...ni.values()].filter((n) => nr.has(n.id) && (nr.get(n.id)!.type !== n.type || nr.get(n.id)!.profile !== n.profile || params(nr.get(n.id)!) !== params(n))).map((n) => n.id),
    missingEdges: [...ei.keys()].filter((k) => !er.has(k)),
    extraEdges: [...er.keys()].filter((k) => !ei.has(k)),
    edgeAttrs: [...ei.values()].filter((e) => er.has(e.id) && edgeAttrs(er.get(e.id)!) !== edgeAttrs(e)).map((e) => e.id),
  };
}

// ---- simulation -------------------------------------------------------------------------------------

export type Verdict = { testCase: string; checks: Record<string, boolean>; bottleneck: string[] };

export function verdictOf(graph: DesignGraph, tc: TestCase): Verdict {
  const r: SimResult = simulate(graph, tc, { seed: tc.seed, maxRequests: RUN_REQUESTS });
  return { testCase: tc.id, checks: Object.fromEntries(r.invariants.map((i) => [i.id, i.pass])), bottleneck: r.nodes.filter((n) => n.bottleneck).map((n) => n.id).sort() };
}

const sameVerdict = (a: Verdict, b: Verdict) => JSON.stringify(a.checks) === JSON.stringify(b.checks) && a.bottleneck.join() === b.bottleneck.join();

// Run for real on the read graph: every intended node walked, and the clients send the offered load.
// Each request of an operation takes every client edge that carries it, so the calls along client
// edges add up to the offered rate times the edges each operation takes.
export function realRun(graph: DesignGraph, intended: DesignGraph, tc: TestCase): { missing: string[]; offered: number; arrived: number; ok: boolean } {
  const run = runForReal(graph, tc, tc.seed, { requests: 4000, simMaxRequests: 1000 });
  const have = new Set(run.nodes.map((n) => n.id));
  const missing = intended.nodes.map((n) => n.id).filter((id) => !have.has(id));
  const clients = new Set(graph.nodes.filter((n) => n.type === "client").map((n) => n.id));
  const out = graph.edges.filter((e) => clients.has(e.from));
  const arrived = out.reduce((t, e) => t + (run.phases[0].edges[e.id] ?? 0), 0);
  const offered = tc.load.operations.reduce((t, o) => t + tc.load.rps * o.share * out.filter((e) => !e.ops || e.ops.includes(o.name)).length, 0);
  const ok = !missing.length && Math.abs(arrived - offered) <= Math.max(1, offered * 0.03);
  return { missing, offered: Math.round(offered), arrived, ok };
}

// ---- one drawing, every stage ---------------------------------------------------------------------------

export type Tier1 = { accounted: string[]; untapped: string[]; ignoredRead: string[]; entryPoints: boolean; pure: boolean };
export type Row = {
  id: string;
  scenario: string;
  style: Intent["style"];
  heldOut: boolean;
  png?: string;
  generated?: boolean;
  error?: string;
  tier1: Tier1;
  readBack: string[]; // node labels as read, "type label"
  diff: Diff;
  expected: Verdict[];
  actual: Verdict[];
  verdictMatches: boolean;
  temptingFails?: boolean; // tempting only: the intended design fails some check
  real?: { ok: boolean; missing: string[]; offered: number; arrived: number };
  taps: { accepted: number; rejected: number; manual: number; total: number };
  offered: number;
  rightShare: number;
  stage: Stage | "none";
  note: string;
  labels: Record<string, string>; // element id -> what the learner wrote, for the report
  unstated: string[]; // capacity the intent has and the drawing never states: reported, not expected
};

// Drawings whose intent the simulator cannot express (decided with the Lead, GH-98): reported at
// graph→sim and left out of the tempting count, never "fixed" in the reader or the corpus.
export const MODEL_LIMITS: Record<string, string> = {
  "cache-goes-down-tempting": "the model can't express this: every cache instance restarting at once",
};

export type Scenarios = (id: string) => { testCases: TestCase[]; ops: Op[] };

export function evaluate(d: Drawing, scenarios: Scenarios, opts: { real?: boolean; labels?: LabelModel } = {}): Row {
  const base = { id: d.id, scenario: d.intent.scenario, style: d.intent.style, heldOut: d.intent.heldOut, png: d.png, ...(d.generated ? { generated: true } : {}) };
  const empty: Diff = { missingNodes: [], extraNodes: [], nodeAttrs: [], missingEdges: [], extraEdges: [], edgeAttrs: [] };
  const broken = (stage: Stage, note: string): Row => ({ ...base, labels: {}, unstated: [], error: note, tier1: { accounted: [], untapped: [], ignoredRead: [], entryPoints: true, pure: true }, readBack: [], diff: empty, expected: [], actual: [], verdictMatches: false, taps: { accepted: 0, rejected: 0, manual: 0, total: 0 }, offered: 0, rightShare: 0, stage, note });
  if (d.error) return broken("draw→scene", d.error);
  const s0 = scene(d.elements);
  // Copies are interchangeable: whichever the reader picks stands for the node the intent names.
  const same = new Map(d.intent.nodes.flatMap((n) => (n.copies ?? []).map((c) => [c, n.elementId] as const)));
  const canon0 = canonOf(s0, same);
  const unknown = [...d.intent.nodes.map((n) => n.elementId), ...d.intent.edges.flatMap((e) => [e.from, e.to]), ...d.intent.ignore].filter((id) => !s0.byId.has(id));
  if (unknown.length) return broken("draw→scene", `intent names elements not in the export: ${unknown.slice(0, 4).join(", ")}`);
  let sc: ReturnType<Scenarios>;
  try {
    sc = scenarios(d.intent.scenario);
  } catch (e) {
    return broken("draw→scene", (e as Error).message);
  }

  // Tier 1.2: reading changes nothing by itself, and the raw board only holds palette components.
  const before = JSON.stringify(d.elements);
  const offeredAtFirst = cardsFor(d.elements, sc.ops, opts.labels);
  const pure = JSON.stringify(d.elements) === before && JSON.stringify(accept(d.elements, [])) === before;
  const raw = canvasToGraph(d.elements.filter((e) => !(e.type === "text" && e.containerId)));
  const rawNodeEls = elementOfNode(s0);
  const untapped = raw.graph.nodes.map((n) => rawNodeEls.get(n.id) ?? n.id).filter((id) => !isComponent(s0.byId.get(id) ?? ({} as El)));

  // The intended graph, with the read board's profiles where the intent names none.
  const ignore = new Set(d.intent.ignore.map(canon0));
  const stated = statedOnly(d.intent, s0, canon0);
  const meant = stated.intent;
  const allOps = sc.ops.map((o) => o.name);
  const firstPass = intendedGraph(meant, canon0, new Map(), allOps);
  const { elements: after, judged } = acceptByIntent(d.elements, firstPass.graph, ignore, sc.ops, same, opts.labels);
  const s1 = scene(after);
  const nodeEl = elementOfNode(s1);
  const canon1 = canonOf(s1, same);
  const readRaw = boardToGraph(after);
  const read = canonical(readRaw.graph, (id) => canon1(nodeEl.get(id) ?? id), allOps);
  const intended = intendedGraph(meant, canon0, new Map(read.nodes.map((n) => [n.id, n])), allOps);

  // Tier 1.3: notes, titles and legends never become nodes, edges or cards.
  const ignoredRead = [
    ...read.nodes.map((n) => n.id).filter((id) => ignore.has(id)),
    // A card to leave a reply arrow out is not reading it into the run.
    ...offeredAtFirst.filter((x) => x.kind !== "drop").flatMap((x) => ("elementId" in x && x.kind !== "bind" ? [canon0(x.elementId)] : [canon0((x as { arrowId: string }).arrowId)])).filter((id) => ignore.has(id)),
  ];
  // Tier 1.4: the converter every entry point calls agrees with the plain converter.
  const plain = canvasToGraph(after.filter((e) => !(e.type === "text" && e.containerId)) as El[]);
  const entryPoints = JSON.stringify(canonical(plain.graph, undefined, allOps)) === JSON.stringify(canonical(readRaw.graph, undefined, allOps));
  // Tier 1.1: every drawn thing is in the run, offered as a card, or left out with a reason.
  const inRun = new Set<string>([...nodeEl.values(), ...readRaw.graph.edges.map((e) => e.id)]);
  for (const e of s1.live) if (e.type === "arrow" && readRaw.graph.edges.some((g) => g.id === String(sdmOf(e)?.id ?? e.id))) inRun.add(e.id);
  const cards = new Set(judged.flatMap(({ suggestion: x }) => ("elementId" in x && x.kind !== "bind" ? [x.elementId] : [(x as { arrowId: string }).arrowId])));
  const out = new Set(leftOut(after).map((x) => x.elementId));
  const accounted = s0.live
    .filter((e) => !(e.type === "text" && e.containerId) && !e.customData?.sdmPart && !(s0.owner.has(e.id) && s0.owner.get(e.id) !== e.id))
    .map((e) => e.id)
    .filter((id) => !inRun.has(id) && !cards.has(id) && !out.has(id) && !inRun.has(canon1(id)));

  const dif = diff(intended.graph, read);
  const right = judged.filter((j) => j.right).length;
  const taps = { accepted: right, rejected: judged.length - right, manual: diffSize(dif), total: right + diffSize(dif) };
  const tier1: Tier1 = { accounted, untapped, ignoredRead, entryPoints, pure };
  const readBack = read.nodes.map((n) => `${n.type}${n.params && Object.keys(n.params).length ? ` ${JSON.stringify(n.params)}` : ""}`);

  let expected: Verdict[] = [];
  let actual: Verdict[] = [];
  let stage: Row["stage"] = "none";
  let note = "";
  if (MODEL_LIMITS[d.id]) {
    stage = "graph→sim";
    note = MODEL_LIMITS[d.id];
  } else if (intended.warnings.length) {
    stage = "graph→sim";
    note = `the model can't express the intent: ${intended.warnings[0]}`;
  }
  try {
    expected = sc.testCases.map((tc) => verdictOf(intended.graph, tc));
    actual = sc.testCases.map((tc) => verdictOf(read, tc));
  } catch (e) {
    stage = "graph→sim";
    note = `simulator threw: ${(e as Error).message.slice(0, 120)}`;
  }
  // A scenario with no simulated cases (a data-model board) is compared by graph alone.
  const verdictMatches = sc.testCases.length ? expected.length > 0 && expected.every((v, i) => sameVerdict(v, actual[i])) : diffSize(dif) === 0;
  const temptingFails = d.intent.style === "tempting" ? expected.some((v) => Object.values(v.checks).some((p) => !p)) : undefined;

  if (stage === "none" && !verdictMatches) {
    // Where it broke: a drawn component or arrow the reader never offered, or one it offered and the
    // converter still did not take after the tap.
    const tapped = new Set(judged.filter((j) => j.right).flatMap(({ suggestion: x }) => ("elementId" in x ? [canon1(x.elementId)] : []).concat("arrowId" in x ? [x.arrowId] : [])));
    const lostAfterTap = dif.missingNodes.filter((id) => tapped.has(id));
    stage = lostAfterTap.length ? "accept→graph" : "scene→reader";
    note = describe(dif, labels0(d.intent, canon0, s0)) || "same graph, different verdict";
  }
  let real: Row["real"];
  if (opts.real && sc.testCases[0] && stage === "none") {
    real = realRun(read, intended.graph, sc.testCases[0]);
    if (!real.ok && real.missing.length && real.missing.every((id) => dif.missingNodes.includes(id))) {
      // The run never had them: the reader lost them, and the verdict only happened to agree.
      stage = "scene→reader";
      note = `same verdict, but missing ${real.missing.length} intended node(s): ${describe(dif, labels0(d.intent, canon0, s0))}`;
    } else if (!real.ok) {
      stage = "sim→engines";
      note = real.missing.length ? `Run for real lost ${real.missing.join(", ")}` : `Run for real: ${real.arrived.toFixed(0)} arrived of ${real.offered} offered`;
    }
  }
  if (stage === "none" && diffSize(dif)) note = `verdict holds; graph differs: ${describe(dif, labels0(d.intent, canon0, s0))}`;
  const labels: Record<string, string> = {};
  for (const n of d.intent.nodes) labels[canon0(n.elementId)] = n.label ?? s0.textOf.get(canon0(n.elementId)) ?? n.type;
  const said = (id: string) => id.split(">").map((x) => labels[x] ?? x).join("→");
  const unstated = stated.unstated.map((u) => (u.ops ? `${said(u.elementId)} ops=${u.ops.join("+")}` : `${said(u.elementId)} ${u.param}=${u.value}`));
  return { ...base, labels, unstated, tier1, readBack, diff: dif, expected, actual, verdictMatches, temptingFails, real, taps, offered: judged.length, rightShare: judged.length ? right / judged.length : 1, stage, note };
}

const labels0 = (intent: Intent, canon: (id: string) => string, s: Scene): Record<string, string> =>
  Object.fromEntries(intent.nodes.map((n) => [canon(n.elementId), n.label ?? s.textOf.get(canon(n.elementId)) ?? n.type]));

// Ids said as the learner's labels: "Cache", "App>Cache".
export function describe(d: Diff, labels: Record<string, string> = {}): string {
  const parts: string[] = [];
  const name = (id: string) => id.split("#")[0].split(">").map((x) => labels[x] ?? x).join("→") + (id.includes("#") ? ` (${id.split("#")[1]})` : "");
  const say = (xs: string[], what: string) => xs.length && parts.push(`${what} ${xs.slice(0, 4).map(name).join(", ")}${xs.length > 4 ? ` +${xs.length - 4}` : ""}`);
  say(d.missingNodes, "missing node");
  say(d.extraNodes, "extra node");
  say(d.nodeAttrs, "node attrs");
  say(d.missingEdges, "missing edge");
  say(d.extraEdges, "extra edge");
  say(d.edgeAttrs, "edge attrs");
  return parts.join("; ");
}
