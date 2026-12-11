import { DesignGraph, GraphEdge, GraphNode } from "@/src/contracts/graph";
import { isOutline, type El } from "./outline";
import type { CanvasElement } from "./types";

// Graph ids come from customData.sdm.id, not Excalidraw element ids: Excalidraw regenerates element
// ids when skeletons are converted, so only sdm.id survives save, reload and graphToElements.
export function canvasToGraph(elements: readonly CanvasElement[]): { graph: DesignGraph; warnings: string[] } {
  const warnings: string[] = [];
  const nodes: GraphNode[] = [];
  const nodeIdByElement = new Map<string, string>();

  for (const el of elements) {
    if (el.isDeleted) continue;
    const sdm = el.customData?.sdm as Record<string, unknown> | undefined;
    if (el.type === "arrow") continue;
    if (el.type === "text" && el.containerId) continue; // the label of a shape
    // Marks of a kit shape (icon, slots, caps) belong to its outline; they are not doodles.
    if (el.customData?.sdmPart) continue;
    // Entity cards are the data model's layer (canvasToModel), not components of the design.
    if (el.customData?.sdmEntity) continue;
    if (!sdm || typeof sdm !== "object" || !("type" in sdm)) {
      warnings.push(`Ignored a ${el.type} that is not a component (doodle).`);
      continue;
    }
    const parsed = GraphNode.safeParse({ ...sdm, id: sdm.id ?? el.id });
    if (!parsed.success) {
      warnings.push(`Ignored a component with invalid data: ${parsed.error.issues[0]?.message ?? "unknown"}.`);
      continue;
    }
    if (nodes.some((n) => n.id === parsed.data.id)) {
      warnings.push(`Ignored a second component with id ${parsed.data.id}.`);
      continue;
    }
    nodes.push(parsed.data);
    nodeIdByElement.set(el.id, parsed.data.id);
  }

  // Arrows bind to a component's invisible outline (outline.ts): it stands for the node in its group.
  const groupNode = new Map<string, string>();
  for (const el of elements as readonly El[]) if (nodeIdByElement.has(el.id) && el.groupIds?.[0]) groupNode.set(el.groupIds[0], nodeIdByElement.get(el.id)!);
  for (const el of elements as readonly El[]) {
    const node = !el.isDeleted && isOutline(el) ? groupNode.get(el.groupIds?.[0] ?? "") : undefined;
    if (node) nodeIdByElement.set(el.id, node);
  }

  const cards = new Set(elements.filter((e) => !e.isDeleted && e.customData?.sdmEntity).map((e) => e.id));
  const edges: GraphEdge[] = [];
  for (const el of elements) {
    if (el.isDeleted || el.type !== "arrow") continue;
    // An arrow drawn to or from an entity card is a note about the data model, not a request path.
    if ((el.startBinding && cards.has(el.startBinding.elementId)) || (el.endBinding && cards.has(el.endBinding.elementId))) continue;
    const from = el.startBinding ? nodeIdByElement.get(el.startBinding.elementId) : undefined;
    const to = el.endBinding ? nodeIdByElement.get(el.endBinding.elementId) : undefined;
    if (!from || !to) {
      warnings.push("Ignored an arrow that is not attached to a component at both ends.");
      continue;
    }
    const sdm = (el.customData?.sdm ?? {}) as Record<string, unknown>;
    const parsed = GraphEdge.safeParse({ ...sdm, id: sdm.id ?? el.id, from, to });
    if (!parsed.success) {
      warnings.push(`Ignored an arrow with invalid data: ${parsed.error.issues[0]?.message ?? "unknown"}.`);
      continue;
    }
    edges.push(parsed.data);
  }

  return { graph: DesignGraph.parse({ version: 1, nodes, edges: inferCacheAside(nodes, edges) }), warnings };
}

// A node that calls a cache and a database, where the cache has no edge to that database, is doing
// cache-aside: the database call becomes a later group that runs only on a cache miss.
function inferCacheAside(nodes: GraphNode[], edges: GraphEdge[]): GraphEdge[] {
  const type = new Map(nodes.map((n) => [n.id, n.type]));
  const out = edges.map((e) => ({ ...e }));
  const overlaps = (a: GraphEdge, b: GraphEdge) => !a.ops || !b.ops || a.ops.some((o) => b.ops!.includes(o));
  for (const store of out) {
    if (type.get(store.to) !== "database" || store.missOf) continue;
    const cache = out.find(
      (c) =>
        c.from === store.from &&
        type.get(c.to) === "cache" &&
        !c.async &&
        overlaps(c, store) &&
        !out.some((x) => x.from === c.to && x.to === store.to),
    );
    if (!cache) continue;
    store.order = cache.order + 1;
    store.missOf = cache.id;
  }
  return out;
}

// A pasted or duplicated component keeps its source's customData, so two shapes would share one
// sdm.id and the converter would drop the copy and its arrows. Learners copy boxes to mean replicas:
// give each later copy its own id, derived from its element id so it is stable once saved.
export function reidCopies<T extends CanvasElement>(elements: readonly T[]): readonly T[] {
  const seen = new Set<string>();
  let changed = false;
  const out = elements.map((el) => {
    const sdm = el.customData?.sdm as Record<string, unknown> | undefined;
    if (el.isDeleted || !sdm || typeof sdm.id !== "string") return el;
    if (!seen.has(sdm.id)) { seen.add(sdm.id); return el; }
    changed = true;
    let id = `${sdm.id}_${el.id.slice(0, 6)}`;
    for (let k = 2; seen.has(id); k++) id = `${sdm.id}_${el.id.slice(0, 6)}${k}`;
    seen.add(id);
    return { ...el, customData: { ...el.customData, sdm: { ...sdm, id } } };
  });
  return changed ? out : elements;
}
