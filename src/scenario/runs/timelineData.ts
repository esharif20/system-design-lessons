// Pure helpers for the timeline view (GH-96): the lines to draw from a SimResult series, the target
// lines from the test case's checks, and clock labels.
import type { Invariant, Series } from "@/src/contracts";

// `over`: what the readout adds when the value is past the target ("over the 250 ms target").
export type Track = { key: string; label: string; unit: "ms" | "%"; values: number[]; ghost?: number[]; target?: number; targetLabel?: string; over?: string };

// p99 of one operation, or the worst operation in each window (as checks without `op` read it).
export const p99Line = (s: Series, op?: string) => s.windows.map((w) => (op ? (w.ops[op]?.p99Ms ?? 0) : Math.max(0, ...Object.values(w.ops).map((o) => o.p99Ms))));

// Error rate across all operations in each window, weighted by requests.
export const errorLine = (s: Series, op?: string) =>
  s.windows.map((w) => {
    const os = op ? [w.ops[op]].filter(Boolean) : Object.values(w.ops);
    const n = os.reduce((t, o) => t + o.count, 0);
    return n ? os.reduce((t, o) => t + o.errorRate * o.count, 0) / n : 0;
  });

// The node that runs hottest at its peak: the one worth watching.
export function busiestNode(s: Series): string | undefined {
  let best: string | undefined;
  let top = -1;
  for (const w of s.windows)
    for (const [id, u] of Object.entries(w.nodes))
      if (u > top) {
        top = u;
        best = id;
      }
  return best;
}

export const utilLine = (s: Series, node: string) => s.windows.map((w) => w.nodes[node] ?? 0);

// A ghost only lines up when both runs share window width; otherwise it is left out.
const ghostOf = (prev: Series | undefined, cur: Series, f: (s: Series) => number[]) => (prev && prev.windowS === cur.windowS ? f(prev) : undefined);

export function tracks(s: Series, opts: { previous?: Series; checks?: Invariant[]; op?: string } = {}): Track[] {
  const { previous, checks = [] } = opts;
  // With no operation chosen, follow the one the p99 check names, so its target line applies.
  const p99Check = checks.find((c) => c.kind === "p99_below" && (opts.op === undefined || c.op === undefined || c.op === opts.op));
  const op = opts.op ?? (p99Check?.kind === "p99_below" ? p99Check.op : undefined);
  const errCheck = checks.find((c) => c.kind === "error_rate_below");
  const out: Track[] = [
    {
      key: "p99",
      label: op ? `p99 of ${op}` : "p99, worst operation",
      unit: "ms",
      values: p99Line(s, op),
      ghost: ghostOf(previous, s, (x) => p99Line(x, op)),
      ...(p99Check?.kind === "p99_below" ? { target: p99Check.ms, targetLabel: `target ${p99Check.ms} ms`, over: `over the ${p99Check.ms} ms target` } : {}),
    },
    {
      key: "errors",
      label: "errors",
      unit: "%",
      values: errorLine(s, op).map((x) => x * 100),
      ghost: ghostOf(previous, s, (x) => errorLine(x, op).map((v) => v * 100)),
      ...(errCheck?.kind === "error_rate_below" ? { target: errCheck.max * 100, targetLabel: `target ${pct(errCheck.max * 100)}`, over: `over the ${pct(errCheck.max * 100)} target` } : {}),
    },
  ];
  const node = busiestNode(s);
  if (node)
    out.push({
      key: "util",
      label: `utilisation of ${node}`,
      unit: "%",
      values: utilLine(s, node).map((x) => x * 100),
      ghost: ghostOf(previous, s, (x) => utilLine(x, node).map((v) => v * 100)),
      target: 100,
      targetLabel: "saturated at 100%",
      over: "saturated",
    });
  if (s.windows.some((w) => w.queueLagP99Ms !== undefined))
    out.push({ key: "lag", label: "queue lag p99", unit: "ms", values: s.windows.map((w) => w.queueLagP99Ms ?? 0), ghost: ghostOf(previous, s, (x) => x.windows.map((w) => w.queueLagP99Ms ?? 0)) });
  return out;
}

// "09:00" plus 305 s is "09:05:05"; without a start, minutes and seconds from zero ("5:05").
export function clockLabel(atS: number, start?: string): string {
  const t = Math.round(atS);
  if (!start) return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
  const [h, m] = start.split(":").map(Number);
  const total = (h * 3600 + m * 60 + t) % 86400;
  const hh = String(Math.floor(total / 3600)).padStart(2, "0");
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const ss = total % 60;
  return ss ? `${hh}:${mm}:${String(ss).padStart(2, "0")}` : `${hh}:${mm}`;
}

export const pct = (v: number) => `${v < 10 ? Math.round(v * 10) / 10 : Math.round(v)}%`;
export const fmt = (v: number, unit: Track["unit"]) => (unit === "%" ? pct(v) : `${v < 10 ? Math.round(v * 10) / 10 : Math.round(v)} ms`);

// The windows where a track is over its target, as [first, last] index runs, for shading.
export function overRuns(values: number[], target?: number): [number, number][] {
  if (target === undefined) return [];
  const runs: [number, number][] = [];
  values.forEach((v, i) => {
    if (v <= target) return;
    const last = runs.at(-1);
    if (last && last[1] === i - 1) last[1] = i;
    else runs.push([i, i]);
  });
  return runs;
}
