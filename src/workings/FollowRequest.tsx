"use client";
// "Follow a request": three requests from the run, walked box by box like a trace in a real
// monitoring tool. Each bar is to scale and starts where the one before it ended.
import { useEffect, useRef, useState } from "react";
import type { DesignGraph, SimResult, TestCase } from "@/src/contracts";
import type { Hop, RequestTrace } from "@/src/sim/des";
import { useReducedMotion } from "@/src/scenario/useReducedMotion";
import { dwell, hopMs, progress } from "./playback";
import { runOf, traceRun, type TraceRequest, type TraceResponse } from "./traceRun";

const KIND: Record<RequestTrace["kind"], { tab: string; line: string }> = {
  fast: { tab: "Fast", line: "About 1 in 20 requests is this quick or quicker." },
  median: { tab: "Median", line: "Half the requests are quicker than this one, half slower." },
  p99: { tab: "Slowest 1%", line: "A p99 request: only 1 in 100 takes longer." },
};
const PARTS = [
  { key: "travelMs", label: "Network", cls: "bg-faint" },
  { key: "waitMs", label: "Waiting in line", cls: "bg-bad" },
  { key: "workMs", label: "Being served", cls: "bg-accent" },
] as const;

const t1 = (v: number) => (v === 0 ? "0" : v < 0.01 ? "<0.01" : v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.round(v).toLocaleString("en-GB"));

async function ask(req: TraceRequest, held: { current: Worker | null }): Promise<TraceResponse> {
  if (typeof Worker === "undefined") return traceRun(req);
  const w = (held.current = new Worker(new URL("./trace.worker.ts", import.meta.url), { type: "module" }));
  try {
    return await new Promise<TraceResponse>((ok) => {
      w.onmessage = (e: MessageEvent<TraceResponse>) => ok(e.data);
      w.onerror = () => ok({ error: "The simulator stopped unexpectedly. Try again." });
      w.postMessage(req);
    });
  } finally {
    w.terminate();
  }
}

export function FollowRequest({ graph, testCase, result, maxRequests, labelOf }: { graph: DesignGraph; testCase: TestCase; result: SimResult; maxRequests: number; labelOf: (id: string) => string }) {
  const [traces, setTraces] = useState<RequestTrace[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<RequestTrace["kind"]>("median");
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);

  async function follow() {
    setBusy(true);
    setError(null);
    const r = await ask({ graph, testCase, maxRequests, ...runOf(result) }, worker);
    setBusy(false);
    if ("error" in r) return setError(r.error);
    setTraces(r.trace);
  }

  const shown = traces?.find((t) => t.kind === kind) ?? traces?.[0];
  return (
    <section aria-label="Follow a request">
      <h3 className="t-label">Follow a request</h3>
      <p className="t-caption mt-0.5 max-w-[68ch]">See where three requests from the simulation spent their time: one fast, one median, one among the slowest.</p>
      {!traces && <button type="button" onClick={() => void follow()} disabled={busy} className="mt-2 min-h-11 rounded-lg border border-grid-major bg-paper px-4 text-sm font-semibold text-ink transition-colors duration-150 hover:border-ink disabled:opacity-50 motion-reduce:transition-none">{busy ? "Finding three requests" : "Follow a request"}</button>}
      {error && <p role="alert" className="t-ui mt-2 text-bad">{error}</p>}
      {traces && !shown && <p role="status" className="t-ui mt-2">No request was answered in this run, so there is none to follow.</p>}
      {traces && shown && (
        <>
          <div role="group" aria-label="Which request" className="mt-2 inline-flex gap-0.5 rounded-lg border border-grid-major bg-[#f3f5f9] p-0.5">
            {traces.map((t) => (
              <button key={t.kind} type="button" aria-pressed={t === shown} onClick={() => setKind(t.kind)} className={`min-h-9 rounded-md px-3 text-sm font-medium transition-colors duration-150 pointer-coarse:min-h-11 motion-reduce:transition-none ${t === shown ? "bg-accent text-white" : "text-muted hover:text-ink"}`}>{KIND[t.kind].tab}</button>
            ))}
          </div>
          <Trace key={shown.kind} trace={shown} many={!!result.samples} labelOf={labelOf} />
        </>
      )}
    </section>
  );
}

function Trace({ trace, many, labelOf }: { trace: RequestTrace; many: boolean; labelOf: (id: string) => string }) {
  const reduced = useReducedMotion();
  const dwells = dwell(trace.hops);
  const length = dwells.reduce((a, b) => a + b, 0);
  const [play, setPlay] = useState(0); // bumped to replay
  const [t, setT] = useState(0);
  useEffect(() => {
    if (reduced) return;
    let frame = 0;
    let from: number | null = null;
    const tick = (now: number) => {
      from ??= now;
      setT(now - from);
      if (now - from < length) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [reduced, length, play]);

  const at = progress(dwells, reduced ? length : t);
  const done = reduced || t >= length;
  const here = done ? -1 : at.findIndex((p) => p < 1);
  const scale = trace.totalMs || 1;
  const offsets = trace.hops.map((_, i) => trace.hops.slice(0, i).reduce((s, h) => s + hopMs(h), 0));
  const sum = (key: (typeof PARTS)[number]["key"]) => trace.hops.reduce((s, h) => s + h[key], 0);
  return (
    <div className="@container mt-3">
      <p className="t-ui"><span className="num font-semibold">{t1(trace.totalMs)} ms</span> for one {trace.op.replaceAll("_", " ")}. {KIND[trace.kind].line}</p>
      <ol className="mt-2" aria-label="Boxes the request went through">
        {trace.hops.map((h, i) => (
          <li key={i} data-hop aria-current={i === here ? "step" : undefined} className={`grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-t border-grid-fine px-2 py-2 transition-colors duration-150 motion-reduce:transition-none @2xl:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_16rem] ${i === here ? "bg-[#eef0fb]" : ""}`}>
            <span className="t-ui min-w-0">
              <span className="block truncate">{labelOf(h.nodeId)}</span>
              {(h.cache || h.alongside > 0) && <span className="t-caption block">{[h.cache && `Cache ${h.cache}`, h.alongside > 0 && `slowest of ${h.alongside + 1} calls at once`].filter(Boolean).join(", ")}</span>}
            </span>
            <Bar hop={h} from={offsets[i] / scale} scale={scale} at={at[i]} moving={i === here} />
            <span className="t-caption text-end @2xl:text-start">wait <span className="num text-ink">{t1(h.waitMs)}</span>, work <span className="num text-ink">{t1(h.workMs)}</span> ms</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-grid-major px-2 py-2">
        {PARTS.map((p) => <span key={p.key} className="t-caption flex items-center gap-1.5"><span aria-hidden className={`size-2.5 rounded-[2px] ${p.cls}`} />{p.label} <span className="num text-ink">{t1(sum(p.key))} ms</span></span>)}
        {!reduced && <button type="button" onClick={() => { setT(0); setPlay((n) => n + 1); }} disabled={!done} className="ms-auto min-h-9 rounded-md px-3 text-sm font-medium text-accent disabled:opacity-50 pointer-coarse:min-h-11">Play again</button>}
      </div>
      <p className="t-caption px-2">{many ? "From the one run nearest the middle of the results above, so totals can differ a little." : "From the same run as the results above."}</p>
    </div>
  );
}

function Bar({ hop, from, scale, at, moving }: { hop: Hop; from: number; scale: number; at: number; moving: boolean }) {
  const width = hopMs(hop) / scale;
  return (
    <span aria-hidden className="relative order-last col-span-full h-3 rounded-[2px] bg-grid-fine @2xl:order-none @2xl:col-span-1">
      <span className="absolute inset-y-0 flex min-w-[3px] overflow-hidden rounded-[2px]" style={{ left: `min(${from * 100}%, calc(100% - 3px))`, width: `${width * 100}%`, clipPath: `inset(0 ${(1 - at) * 100}% 0 0)` }}>
        {PARTS.map((p) => <span key={p.key} className={p.cls} style={{ flex: `${hop[p.key]} 0 0` }} />)}
      </span>
      {moving && <span className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-paper bg-ink" style={{ left: `${(from + width * at) * 100}%` }} />}
    </span>
  );
}
