// "What I understood" (GH-94 stage 4): the board as the simulator will read it, said back on the
// learner's own drawing. Every recognised box gets a chip, every arrow says what it carries, every
// ignored thing says why, and each operation's path is spelt out before Run. Pure: the Whiteboard only
// positions what this returns.
import type { DesignGraph, GraphEdge } from "@/src/contracts";
import { leftOut } from "@/src/labs/design/leftOut";
import { TYPE_LABEL } from "../kit";
import type { CanvasElement } from "../types";
import { isComponent, scene, type El, type Op, type Suggestion } from "./suggest";

export type Mark = { elementId: string; kind: "node" | "edge" | "ignored"; text: string };
export type PathLine = { op: string; kind: "read" | "write"; path: string; unserved: boolean };

const PROFILE_NAME: Record<string, string> = { redis: "Redis", memcached: "Memcached", postgres: "Postgres", mysql: "MySQL", cassandra: "Cassandra", kafka: "Kafka", sqs: "SQS", s3: "S3", gcs: "GCS", elasticsearch: "Elasticsearch", opensearch: "OpenSearch", nginx: "nginx", aws_alb: "ALB", cloudfront: "CloudFront", cloudflare: "Cloudflare", kong: "Kong", node: "Node", go: "Go" };
const COUNTS = [["instances", "instances"], ["replicas", "replicas"], ["shards", "shards"], ["partitions", "partitions"], ["consumers", "consumers"]] as const;
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

export function edgeText(e: GraphEdge, opsCount: number): string {
  const parts: string[] = [];
  parts.push(e.ops && e.ops.length < opsCount ? e.ops.join(", ") : "every request");
  if (e.missOf) parts.push("on a cache miss");
  else if (e.order > 0) parts.push(`${ordinal(e.order + 1)} call`);
  if (e.async) parts.push("async, no wait");
  if (e.fanout > 1) parts.push(`×${e.fanout}`);
  return parts.join(" · ");
}

export function readBack(elements: readonly CanvasElement[], graph: DesignGraph, ops: readonly Op[] = []): Mark[] {
  const s = scene(elements);
  const node = new Map(graph.nodes.map((n) => [n.id, n]));
  const edge = new Map(graph.edges.map((e) => [e.id, e]));
  const marks: Mark[] = [];
  for (const e of s.live as El[]) {
    if (e.type === "arrow" || !isComponent(e)) continue;
    const sdm = e.customData!.sdm as { id?: string };
    const n = node.get(sdm.id ?? e.id);
    if (!n) continue;
    const counts = COUNTS.filter(([k]) => (n.params[k] ?? 1) > 1).map(([k, w]) => `×${n.params[k]} ${w}`);
    const brand = PROFILE_NAME[n.profile];
    marks.push({ elementId: e.id, kind: "node", text: [TYPE_LABEL[n.type] + (brand ? ` (${brand})` : ""), ...counts].join(" · ") });
  }
  for (const a of s.live as El[]) {
    if (a.type !== "arrow") continue;
    const id = ((a.customData?.sdm as { id?: string } | undefined)?.id ?? a.id) as string;
    const e = edge.get(id);
    if (e) marks.push({ elementId: a.id, kind: "edge", text: edgeText(e, ops.length) });
  }
  for (const x of leftOut(elements)) marks.push({ elementId: x.elementId, kind: "ignored", text: `Not in the run: ${x.why}` });
  return marks;
}

// One line per operation: the path a request takes, from each client, in the order calls run.
export function pathPreview(graph: DesignGraph, ops: readonly Op[], labelOf: (id: string) => string = (id) => graph.nodes.find((n) => n.id === id)?.label ?? id): PathLine[] {
  const type = new Map(graph.nodes.map((n) => [n.id, n.type]));
  const STORE = new Set(["database", "cache", "object_store", "search_index", "llm_call"]);
  return ops.map((op) => {
    let served = false;
    const walk = (id: string, seen: Set<string>): string => {
      if (seen.has(id)) return `${labelOf(id)} (again: a loop)`;
      const t = type.get(id);
      if (t && STORE.has(t) && (op.kind === "read" || t !== "cache")) served = true;
      const next = new Set(seen).add(id);
      const out = graph.edges.filter((e) => e.from === id && (!e.ops || e.ops.includes(op.name)));
      if (!out.length) return labelOf(id);
      const orders = [...new Set(out.map((e) => e.order))].sort((a, b) => a - b);
      const groups = orders.map((o) =>
        out
          .filter((e) => e.order === o)
          .map((e) => `${walk(e.to, next)}${e.missOf ? " on a miss" : ""}${e.async ? " (async)" : ""}`)
          .join(" and "),
      );
      const tail = groups.join(", then ");
      return `${labelOf(id)} → ${groups.length > 1 || out.length > 1 ? `(${tail})` : tail}`;
    };
    const starts = graph.nodes.filter((n) => n.type === "client");
    const path = starts.length ? starts.map((c) => walk(c.id, new Set())).join("; ") : "no client, so nothing is sent";
    return { op: op.name, kind: op.kind, path, unserved: !served };
  });
}

// A fix-it card: one suggestion said in plain words, with the button's verb.
export function cardText(sug: Suggestion, labelOfElement: (elementId: string) => string): { title: string; verb: string } {
  switch (sug.kind) {
    case "node":
      if (sug.source === "ai") return { title: `AI suggests: ${TYPE_LABEL[sug.type].toLowerCase()} for "${sug.label}". ${sug.why}`, verb: "Use it" };
      return { title: `Treat "${sug.label}" as ${TYPE_LABEL[sug.type].toLowerCase()}${PROFILE_NAME[sug.profile] ? ` (${PROFILE_NAME[sug.profile]})` : ""}?`, verb: "Use it" };
    case "bind":
      return { title: `Attach this arrow's ${sug.end} to ${labelOfElement(sug.elementId)}?`, verb: "Attach" };
    case "edge":
      return { title: `Read the arrow's label: ${sug.why.replace(/^"[^"]*": /, "")}?`, verb: "Apply" };
    case "params":
      if (sug.copies?.length) return { title: `Read the ${sug.copies.length + 1} copies as one component with ${Object.entries(sug.params).map(([k, v]) => `${v} ${k}`).join(", ")}?`, verb: "Combine" };
      return { title: `Set ${Object.entries(sug.params).map(([k, v]) => `${k} to ${v}`).join(", ")}?`, verb: "Set" };
    case "flip":
      return { title: "This arrow points from a store to its caller. Turn it round?", verb: "Turn round" };
    case "drop":
      return { title: "This looks like the reply to a call drawn the other way. Leave it out of the run?", verb: "Leave out" };
    case "line":
      return { title: `Read this line as a call from ${labelOfElement(sug.from)} to ${labelOfElement(sug.to)}?`, verb: "Make it an arrow" };
  }
}
