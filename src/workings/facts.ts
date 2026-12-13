// What a run assumes for one box, in the terms a person would check: the same resolved numbers the
// simulator uses (src/sim/model.ts), with the catalogue's ranges and sources beside them.
import type { GraphNode } from "@/src/contracts/graph";
import { getProfile, type Profile } from "@/src/sim/catalogue";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { buildModel, computeFlows, opLoads, unitCalls } from "@/src/sim/model";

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
  "docs.confluent.io": "Confluent documentation",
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
  storedGb: number; // object stores: what the monthly cost is for
  usdPerMillionReads: number;
  usdPerMillionWrites: number;
  costSource: Source;
  writeCostSource?: Source; // only where writes are priced apart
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
    storedGb: p.usdPerGbMonth ? (prm.storedGb ?? p.storedGb ?? 0) : 0,
    usdPerMillionReads: r.usdPerCall * 1e6,
    usdPerMillionWrites: r.usdPerWriteCall * 1e6,
    costSource: parseSource(perCall),
    ...(p.usdPerWriteCall ? { writeCostSource: parseSource(p.usdPerWriteCall.source) } : {}),
  };
}

// A duration at the precision it deserves: 0.005, 0.5, 12, 1,933.
export const num = (v: number) => (v >= 100 ? Math.round(v).toLocaleString("en-GB") : String(Number(v.toPrecision(2))));
export const range = (s: { low: number; high: number }) => `${num(s.low)}–${num(s.high)}`;

export type Group = { name: string; u: number; slots: number; kind: string; each: number; shown: number; busy: number; waiting: number };
const SHOWN = 16;
const QUEUE_SHOWN = 8;

// A row of work slots at this utilisation. A big pool draws one square for several slots. `waiting`:
// how far demand runs past the slots, in squares.
function group(name: string, u: number, slots: number, kind = "slot"): Group {
  const each = Math.ceil(slots / SHOWN);
  const shown = Math.ceil(slots / each);
  return { name, u, slots, kind, each, shown, busy: Math.min(1, Math.max(0, u)) * shown, waiting: u > 1 ? Math.min(QUEUE_SHOWN, Math.max(1, Math.ceil((u - 1) * shown))) : 0 };
}

// The slots of one box, in groups that are busy to the same degree. A result's utilisation is its
// busiest group's, so a replicated database is split: leaders take every write, followers only a
// share of the reads. The followers' figure is the leaders' scaled by the work the design sends each.
export function groupsOf(graph: DesignGraph, tc: TestCase, result: { id: string; utilisation: number; throughputRps: number }): Group[] {
  const node = graph.nodes.find((n) => n.id === result.id);
  const f = node && factsFor(node);
  if (!node || !f) return [];
  const u = result.utilisation;
  if (node.type === "queue") {
    // A queue's busy % is its consumers' when they, not its partitions, are what is full.
    const partitionsBusy = (result.throughputRps * Math.max(f.read.typical, f.write.typical)) / 1000 / f.slots;
    return u > partitionsBusy * 1.2 ? [group("", u, f.consumers, "consumer")] : [group("", u, f.slots)];
  }
  const model = buildModel(graph);
  const n = model.nodes.get(node.id)!;
  if (n.classes.length < 2) return [group("", u, f.slots)];
  const flows = computeFlows(model, opLoads(tc));
  const load = n.classes.map((_, i) => { const c = unitCalls(flows, n, i); return c.read * n.readMs + c.write * n.writeMs; });
  const top = Math.max(...load);
  // A worker pool is split where a queue has too few partitions to go round (src/sim/model.ts).
  if (node.type !== "database") return n.classes.map((c, i) => group(`${c.count} ${load[i] > 0 ? "working" : "idle"}`, top > 0 ? (u * load[i]) / top : 0, c.count * n.servers));
  return n.classes.map((c, i) => {
    const name = i === 0 ? (c.count === 1 ? "leader" : "leaders") : c.count === 1 ? "follower" : "followers";
    return group(`${c.count} ${name}`, top > 0 ? (u * load[i]) / top : 0, c.count * n.servers);
  });
}
