// What a learner's design has and lacks beside a reference (GH-76). Pure. The words are "not in
// yours" and "not in the reference": a reference is one good answer, so a difference is not a mistake.
import type { ComponentType } from "@/src/contracts/components";
import type { DesignGraph, GraphEdge, GraphNode } from "@/src/contracts/graph";
import { boxOf, type El } from "@/src/whiteboard/outline";
import { TYPE_LABEL } from "./componentMeta";

type Parts = { nodes: GraphNode[]; edges: GraphEdge[] };
// `same` and `missing` hold the reference's nodes and edges, `extra` the learner's.
export type Diff = { same: Parts; missing: Parts; extra: Parts };

const COUNTS = ["instances", "replicas", "shards", "consumers"] as const;
const countOf = (n: GraphNode, k: string) => n.params[k] ?? 1;

// What a node is joined to, by type and direction.
const joins = (g: DesignGraph, id: string) =>
  new Set(g.edges.flatMap((e) => (e.from === id ? [`to ${typeIn(g, e.to)}`] : e.to === id ? [`from ${typeIn(g, e.from)}`] : [])));

// Components match by type as multisets: with two in the reference and one in yours, one is missing.
// Among copies of one type the closest match goes first: joined to the same types, then set to the
// same counts. So a stray copy is the extra one, and equal copies in another order differ in nothing.
function pairNodes(mine: DesignGraph, ref: DesignGraph) {
  const candidates = ref.nodes.flatMap((r) => {
    const wanted = joins(ref, r.id);
    return mine.nodes.filter((m) => m.type === r.type).map((m) => {
      const shared = [...joins(mine, m.id)].filter((j) => wanted.has(j)).length;
      const equal = COUNTS.filter((k) => countOf(m, k) === countOf(r, k)).length;
      return { mine: m, ref: r, score: shared * (COUNTS.length + 1) + equal };
    });
  });
  const taken = new Set<GraphNode>();
  const matched = new Map<GraphNode, GraphNode>(); // reference node -> yours
  for (const c of candidates.sort((a, b) => b.score - a.score)) {
    if (taken.has(c.mine) || matched.has(c.ref)) continue;
    taken.add(c.mine);
    matched.set(c.ref, c.mine);
  }
  return {
    pairs: ref.nodes.flatMap((r) => (matched.has(r) ? [{ mine: matched.get(r)!, ref: r }] : [])),
    missing: ref.nodes.filter((r) => !matched.has(r)),
    extra: mine.nodes.filter((m) => !taken.has(m)),
  };
}

const typeIn = (g: DesignGraph, id: string) => g.nodes.find((n) => n.id === id)?.type;

// Connections match as type to type, once each: a reference often splits one drawn arrow into several
// edges by operation (a cache miss and a write both go app server to database).
function connections(g: DesignGraph) {
  const out = new Map<string, GraphEdge>();
  for (const e of g.edges) {
    const key = `${typeIn(g, e.from)}>${typeIn(g, e.to)}`;
    if (!out.has(key)) out.set(key, e);
  }
  return out;
}

export function structuralDiff(mine: DesignGraph, ref: DesignGraph): Diff {
  const { pairs, missing, extra } = pairNodes(mine, ref);
  const m = connections(mine);
  const r = connections(ref);
  return {
    same: { nodes: pairs.map((p) => p.ref), edges: [...r].filter(([k]) => m.has(k)).map(([, e]) => e) },
    missing: { nodes: missing, edges: [...r].filter(([k]) => !m.has(k)).map(([, e]) => e) },
    extra: { nodes: extra, edges: [...m].filter(([k]) => !r.has(k)).map(([, e]) => e) },
  };
}

// Lower case in a sentence, keeping the initials.
const word = (t: ComponentType) => (/^[A-Z]{2}/.test(TYPE_LABEL[t]) ? TYPE_LABEL[t] : TYPE_LABEL[t].toLowerCase());
const aWord = (t: ComponentType) => `${/^([aeio]|LLM)/i.test(word(t)) ? "an" : "a"} ${word(t)}`;
const plural = (t: ComponentType) => `${word(t)}${/(ch|s|x)$/.test(word(t)) ? "es" : "s"}`;
const several = (n: number, t: ComponentType) => (n === 1 ? aWord(t) : `${n} ${plural(t)}`);
const howMany = (g: DesignGraph, t: ComponentType) => g.nodes.filter((n) => n.type === t).length;

// Plain lines for what the reference has and yours lacks, placed by the reference's own connections.
export function missingLines(mine: DesignGraph, ref: DesignGraph): string[] {
  const { missing } = structuralDiff(mine, ref);
  const lines: string[] = [];
  const types = [...new Set(missing.nodes.map((n) => n.type))];
  const absent = new Set(types.filter((t) => howMany(mine, t) === 0));
  const said = new Set<string>(); // "from>to" connections already in a line
  for (const type of types) {
    if (!absent.has(type)) {
      lines.push(`The reference has ${howMany(ref, type)} ${plural(type)}; yours has ${howMany(mine, type)}.`);
      continue;
    }
    const ids = new Set(ref.nodes.filter((n) => n.type === type).map((n) => n.id));
    const into = ref.edges.filter((e) => ids.has(e.to));
    // A cache beside its store has no edge out: the store is the one reached when it misses.
    const onMiss = ref.edges.filter((e) => into.some((i) => i.id === e.missOf));
    const before = into.map((e) => typeIn(ref, e.from)!)[0];
    const after = [...ref.edges.filter((e) => ids.has(e.from)), ...onMiss].map((e) => typeIn(ref, e.to)!)[0];
    const part = several(ids.size, type);
    if (before) said.add(`${before}>${type}`);
    if (after) said.add(`${type}>${after}`);
    if (before && after) lines.push(`The reference puts ${part} between the ${word(before)} and the ${word(after)}.`);
    else if (before) lines.push(`The reference adds ${part} after the ${word(before)}.`);
    else if (after) lines.push(`The reference adds ${part} in front of the ${word(after)}.`);
    else lines.push(`The reference has ${part}; yours does not.`);
  }
  for (const e of missing.edges) {
    const [from, to] = [typeIn(ref, e.from)!, typeIn(ref, e.to)!];
    if (!absent.has(from) && !absent.has(to)) lines.push(`The reference connects the ${word(from)} to the ${word(to)}; yours does not.`);
    else if (!said.has(`${from}>${to}`)) lines.push(`The reference also connects the ${word(from)} to the ${word(to)}.`);
  }
  return lines;
}

// Replicas and shards change a design without adding a part, so matched parts compare their counts.
export function settingLines(mine: DesignGraph, ref: DesignGraph): string[] {
  const found = new Map<string, { type: ComponentType; k: string; want: number; have: number; times: number }>();
  for (const p of pairNodes(mine, ref).pairs) {
    for (const k of COUNTS) {
      const [have, want] = [countOf(p.mine, k), countOf(p.ref, k)];
      if (have === want) continue;
      const key = `${p.ref.type} ${k} ${want} ${have}`;
      found.set(key, { type: p.ref.type, k, want, have, times: (found.get(key)?.times ?? 0) + 1 });
    }
  }
  return [...found.values()].map(({ type, k, want, have, times }) => {
    const setting = `${want} ${want === 1 ? k.slice(0, -1) : k}`;
    return times === 1
      ? `The reference's ${word(type)} has ${setting}; yours has ${have}.`
      : `${times} of the reference's ${plural(type)} have ${setting}; yours have ${have}.`;
  });
}

export function extraLines(mine: DesignGraph, ref: DesignGraph): string[] {
  const types = [...new Set(structuralDiff(mine, ref).extra.nodes.map((n) => n.type))];
  const unknown = types.filter((t) => howMany(ref, t) === 0);
  return [
    // A surplus copy is a matter of number: the reference does have one.
    ...types.filter((t) => howMany(ref, t) > 0).map((t) => `Yours has ${howMany(mine, t)} ${plural(t)}; the reference has ${howMany(ref, t)}.`),
    ...(unknown.length ? [`Not in the reference: ${unknown.map((t) => several(howMany(mine, t), t)).join(", ")}.`] : []),
  ];
}

const PAD = 10;

// An outline around each marked component, as skeletons for the read-only board: blue for a part the
// other design lacks, dashed for one only the review checks (GH-120), so a box can be both. The canvas
// cannot read a CSS variable, so --accent is written out.
export function markSkeletons(elements: readonly El[], ids: ReadonlySet<string>, review: ReadonlySet<string> = new Set()) {
  const live = elements.filter((e) => !e.isDeleted && e.type !== "arrow");
  return live.flatMap((e) => {
    const sdm = e.customData?.sdm as { id?: string } | undefined;
    const id = sdm ? (sdm.id ?? e.id) : undefined;
    if (id === undefined || !(ids.has(id) || review.has(id))) return [];
    const group = e.groupIds?.[0];
    const box = boxOf(group ? live.filter((p) => p.groupIds?.[0] === group) : [e]);
    return [{
      id: `mark_${id}`, type: "rectangle" as const, x: box.x - PAD, y: box.y - PAD, width: box.w + 2 * PAD, height: box.h + 2 * PAD,
      strokeColor: ids.has(id) ? "#004add" : "#5b6472", strokeWidth: 3, strokeStyle: review.has(id) ? "dashed" as const : "solid" as const, backgroundColor: "transparent", roughness: 0,
    }];
  });
}
