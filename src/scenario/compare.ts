// What a learner's design has and lacks beside a reference (GH-76). Pure. The words are "not in
// yours" and "not in the reference": a reference is one good answer, so a difference is not a mistake.
import type { ComponentType } from "@/src/contracts/components";
import type { DesignGraph, GraphEdge, GraphNode } from "@/src/contracts/graph";
import { boxOf, type El } from "@/src/whiteboard/outline";
import { TYPE_LABEL } from "./componentMeta";

type Parts = { nodes: GraphNode[]; edges: GraphEdge[] };
// `same` and `missing` hold the reference's nodes and edges, `extra` the learner's.
export type Diff = { same: Parts; missing: Parts; extra: Parts };

// Components match by type as multisets: with two in the reference and one in yours, one is missing.
function pairNodes(mine: DesignGraph, ref: DesignGraph) {
  const free = [...mine.nodes];
  const pairs: { mine: GraphNode; ref: GraphNode }[] = [];
  const missing: GraphNode[] = [];
  for (const r of ref.nodes) {
    const i = free.findIndex((m) => m.type === r.type);
    if (i < 0) missing.push(r);
    else pairs.push({ mine: free.splice(i, 1)[0], ref: r });
  }
  return { pairs, missing, extra: free };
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

// One plain line per missing part, placed by the reference's own connections.
export function missingLines(mine: DesignGraph, ref: DesignGraph): string[] {
  const { missing } = structuralDiff(mine, ref);
  const lines: string[] = [];
  const absent = new Set(missing.nodes.map((n) => n.type).filter((t) => !mine.nodes.some((n) => n.type === t)));
  for (const type of new Set(missing.nodes.map((n) => n.type))) {
    if (!absent.has(type)) {
      const have = mine.nodes.filter((n) => n.type === type).length;
      const want = ref.nodes.filter((n) => n.type === type).length;
      lines.push(`The reference has ${want} ${plural(type)}; yours has ${have}.`);
      continue;
    }
    const ids = new Set(ref.nodes.filter((n) => n.type === type).map((n) => n.id));
    const into = ref.edges.filter((e) => ids.has(e.to));
    // A cache beside its store has no edge out: the store is the one reached when it misses.
    const onMiss = ref.edges.filter((e) => into.some((i) => i.id === e.missOf));
    const before = into.map((e) => typeIn(ref, e.from)!)[0];
    const after = [...ref.edges.filter((e) => ids.has(e.from)), ...onMiss].map((e) => typeIn(ref, e.to)!)[0];
    if (before && after) lines.push(`The reference puts ${aWord(type)} between the ${word(before)} and the ${word(after)}.`);
    else if (before) lines.push(`The reference adds ${aWord(type)} after the ${word(before)}.`);
    else if (after) lines.push(`The reference adds ${aWord(type)} in front of the ${word(after)}.`);
    else lines.push(`The reference has ${aWord(type)}; yours does not.`);
  }
  for (const e of missing.edges) {
    const [from, to] = [typeIn(ref, e.from)!, typeIn(ref, e.to)!];
    // An absent part's own line already says where it goes.
    if (!absent.has(from) && !absent.has(to)) lines.push(`The reference connects the ${word(from)} to the ${word(to)}; yours does not.`);
  }
  return lines;
}

const COUNTS = ["instances", "replicas", "shards", "consumers"] as const;

// Replicas and shards change a design without adding a part, so matched parts compare their counts.
export function settingLines(mine: DesignGraph, ref: DesignGraph): string[] {
  return pairNodes(mine, ref).pairs.flatMap((p) =>
    COUNTS.flatMap((k) => {
      const [have, want] = [p.mine.params[k] ?? 1, p.ref.params[k] ?? 1];
      return have === want ? [] : [`The reference's ${word(p.ref.type)} has ${want} ${want === 1 ? k.slice(0, -1) : k}; yours has ${have}.`];
    }),
  );
}

export function extraLine(mine: DesignGraph, ref: DesignGraph): string | null {
  const { extra } = structuralDiff(mine, ref);
  return extra.nodes.length ? `Not in the reference: ${extra.nodes.map((n) => aWord(n.type)).join(", ")}.` : null;
}

const PAD = 10;

// A dashed accent box around each marked component, as skeletons for the read-only board.
export function markSkeletons(elements: readonly El[], ids: ReadonlySet<string>) {
  const live = elements.filter((e) => !e.isDeleted && e.type !== "arrow");
  return live.flatMap((e) => {
    const sdm = e.customData?.sdm as { id?: string } | undefined;
    const id = sdm ? (sdm.id ?? e.id) : undefined;
    if (id === undefined || !ids.has(id)) return [];
    const group = e.groupIds?.[0];
    const box = boxOf(group ? live.filter((p) => p.groupIds?.[0] === group) : [e]);
    return [{
      id: `mark_${id}`, type: "rectangle" as const, x: box.x - PAD, y: box.y - PAD, width: box.w + 2 * PAD, height: box.h + 2 * PAD,
      strokeColor: "#004add", strokeWidth: 3, strokeStyle: "dashed" as const, backgroundColor: "transparent", roughness: 0,
    }];
  });
}
