// What a run assumes for one box, in the terms a person would check: the same resolved numbers the
// simulator uses (src/sim/model.ts), with the catalogue's ranges and sources beside them.
import type { GraphNode } from "@/src/contracts/graph";
import { getProfile, type Profile } from "@/src/sim/catalogue";
import { buildModel } from "@/src/sim/model";

export type Source = { text: string; href?: string; site?: string };

const SITES: Record<string, string> = {
  "gist.github.com": "Latency numbers every programmer should know",
  "aws.amazon.com": "AWS pricing",
  "docs.aws.amazon.com": "AWS documentation",
  "redis.io": "Redis documentation",
  "www.techempower.com": "TechEmpower benchmarks",
  "www.postgresql.org": "PostgreSQL documentation",
  "wiki.postgresql.org": "PostgreSQL wiki",
  "dev.mysql.com": "MySQL documentation",
  "cassandra.apache.org": "Cassandra documentation",
  "kafka.apache.org": "Kafka documentation",
  "www.confluent.io": "Confluent benchmark",
  "artificialanalysis.ai": "Artificial Analysis benchmarks",
  "www.anthropic.com": "Anthropic pricing",
  "docs.anthropic.com": "Anthropic documentation",
  "ai.google.dev": "Gemini API documentation",
  "wondernetwork.com": "WonderNetwork ping times",
  "www.cloudflare.com": "Cloudflare",
  "cloud.google.com": "Google Cloud documentation",
  "www.elastic.co": "Elasticsearch documentation",
  "opensearch.org": "OpenSearch documentation",
  "docs.konghq.com": "Kong documentation",
  "www.nginx.com": "NGINX benchmark",
  "nginx.org": "NGINX documentation",
  "nodejs.org": "Node.js documentation",
  "pkg.go.dev": "Go documentation",
  "github.com": "Memcached wiki",
};

// Catalogue sources read "https://... (what it says)", or are a plain sentence with no link.
export function parseSource(raw: string): Source {
  const m = /^(https?:\/\/\S+)\s*(.*)$/.exec(raw);
  if (!m) return { text: raw };
  const note = (/^\((.*)\)$/.exec(m[2])?.[1] ?? m[2]).replace(") (", "; ");
  const host = new URL(m[1]).hostname;
  return { text: note, href: m[1], site: SITES[host] ?? host.replace(/^www\./, "") };
}

export type Service = { typical: number; low: number; high: number; source: Source };
export type Facts = {
  generic: boolean;
  read: Service;
  write: Service;
  sameService: boolean; // reads and writes take the same time
  usual?: Service; // the catalogue's read time, when the box sets its own service time instead
  units: number;
  unitName: [one: string, many: string];
  perUnit: number;
  slots: number;
  perUnitSource: Source;
  consumers: number; // queues only
  usdPerMonth: number;
  usdPerMillionCalls: number;
  costSource: Source;
};

const UNIT: Partial<Record<GraphNode["type"], [string, string]>> = { database: ["copy", "copies"], queue: ["partition", "partitions"], search_index: ["shard", "shards"] };

function llmService(p: Profile, outputTokens: number): Service {
  const { ttftMs, outputTokensPerS: tps } = p.llm!;
  const at = (first: number, speed: number) => first + (outputTokens / speed) * 1000;
  return { typical: at(ttftMs.typical, tps.typical), low: at(ttftMs.low, tps.high), high: at(ttftMs.high, tps.low), source: parseSource(ttftMs.source) };
}

// Null for a client, which only sends the load.
export function factsFor(node: GraphNode): Facts | null {
  if (node.type === "client") return null;
  const p = getProfile(node.type, node.profile);
  const r = buildModel({ version: 1, nodes: [node], edges: [] }).nodes.get(node.id)!;
  const prm = node.params as Record<string, number | undefined>;
  // Set by the learner, or by the problem's own design: either way no source stands behind it.
  const set = prm.serviceMs;
  const catalogue = (kind: "readMs" | "writeMs"): Service => {
    if (p.llm) return llmService(p, prm.outputTokens ?? p.llm.outputTokens);
    return { typical: p[kind].typical, low: p[kind].low, high: p[kind].high, source: parseSource(p[kind].source) };
  };
  const own = set !== undefined && { typical: set, low: set, high: set, source: { text: "Set on this box." } };
  const read = own || catalogue("readMs");
  const write = own || catalogue("writeMs");
  const perCall = p.llm ? p.llm.usdPerMInputTokens.source : p.usdPerCall.typical > 0 ? p.usdPerCall.source : p.usdPerInstanceMonth.source;
  return {
    generic: node.profile === "generic",
    read,
    write,
    sameService: read.typical === write.typical && read.low === write.low && read.high === write.high,
    ...(own && node.profile !== "generic" ? { usual: catalogue("readMs") } : {}),
    units: r.units,
    unitName: UNIT[node.type] ?? ["instance", "instances"],
    perUnit: r.servers,
    slots: r.units * r.servers,
    perUnitSource: prm.concurrency !== undefined ? { text: "Set on this box." } : parseSource(p.defaults.source),
    consumers: r.consumers,
    usdPerMonth: r.usdPerMonth,
    usdPerMillionCalls: r.usdPerCall * 1e6,
    costSource: parseSource(perCall),
  };
}

// A duration at the precision it deserves: 0.005, 0.5, 12, 1,933.
export const num = (v: number) => (v >= 100 ? Math.round(v).toLocaleString("en-GB") : String(Number(v.toPrecision(2))));
export const range = (s: { low: number; high: number }) => `${num(s.low)}–${num(s.high)}`;

export type Machine = { slots: number; kind: string; each: number; shown: number; busy: number; waiting: number };
const SHOWN = 16;
const QUEUE_SHOWN = 8;

// The row of work slots for a box at this utilisation. A big pool draws one square for several slots.
// `waiting`: how far demand runs past the slots, in squares. A queue's busy % is its consumers' when
// they, not its partitions, are what is full.
export function machineFor(node: GraphNode, result: { utilisation: number; throughputRps: number }): Machine | null {
  const f = factsFor(node);
  if (!f) return null;
  const partitionsBusy = (result.throughputRps * Math.max(f.read.typical, f.write.typical)) / 1000 / f.slots;
  const byConsumers = node.type === "queue" && result.utilisation > partitionsBusy * 1.2;
  const slots = byConsumers ? f.consumers : f.slots;
  const each = Math.ceil(slots / SHOWN);
  const shown = Math.ceil(slots / each);
  const u = Math.max(0, result.utilisation);
  return { slots, kind: byConsumers ? "consumer" : "slot", each, shown, busy: Math.min(1, u) * shown, waiting: u > 1 ? Math.min(QUEUE_SHOWN, Math.max(1, Math.ceil((u - 1) * shown))) : 0 };
}
