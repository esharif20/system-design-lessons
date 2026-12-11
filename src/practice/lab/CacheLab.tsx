"use client";
// The cache lab panel: a real LRU, LFU or FIFO cache replays a seeded key stream and the run plays
// back as a strip of recent requests, a hit-rate line settling against the model's figure, and an
// eviction count. Every number on it is a seeded count, so it reads the same on every machine.
import { useEffect, useMemo, useRef, useState } from "react";
import { POLICIES, STRIP, type CacheInput, type Policy } from "@/src/labs/cache";
import { compareLine, labInput, pct, type CacheTraffic } from "@/src/labs/measured";
import { useReducedMotion } from "@/src/scenario/useReducedMotion";
import { primary } from "@/src/ui/Button";
import { Choice, Tile, usePrevious, ValueStepper } from "./controls";
import { useCacheRun, type CacheRun } from "./useCacheRun";

const POINTS = 60;
// What a Zipf skew means to someone who has not met the word.
export const ZIPF_GLOSS = "a few hot keys, a long tail";
const PLAY_MS = 1100;
const nf = new Intl.NumberFormat("en-GB");

export const POLICY_NAME: Record<Policy, string> = { lru: "LRU", lfu: "LFU", fifo: "FIFO" };
const POLICY_WHY: Record<Policy, string> = {
  lru: "Evicts the key read longest ago.",
  lfu: "Evicts the key read least often. Counts never fade.",
  fifo: "Evicts the key added first, however often it is read.",
};

// Sizes the stepper walks: 1, 1.5, 2, 3, 5 and 7 in each power of ten, so a cache of 10 keys and one
// of 100,000 are both a few presses away. Any exact size can be typed.
export function cacheSizes(keyspace: number): number[] {
  const out: number[] = [];
  for (let p = 1; p <= keyspace; p *= 10) for (const m of [1, 1.5, 2, 3, 5, 7]) if (m * p <= keyspace) out.push(m * p);
  if (out.at(-1) !== keyspace) out.push(keyspace);
  return out;
}

export type CacheLabProps = {
  traffic: CacheTraffic;
  initial?: Partial<Pick<CacheInput, "capacity" | "policy">>;
  seed?: number;
  modelRate?: number | null; // the simulator's assumption, drawn as a dashed line
  target?: number; // a challenge's goal, drawn as a dashed line so the aim is visible on the chart
  onUseMeasured?: (run: CacheInput, hitRate: number) => void;
  measuredInUse?: boolean;
  onRun?: (run: CacheRun) => void; // challenges read the counts from here
  title?: string;
  onClose?: () => void;
  stickyFooter?: boolean; // in a scrolling dialog, keep the result and "Use measured" in reach
};

export function CacheLab({ traffic, initial, seed = 1, modelRate = null, target, onUseMeasured, measuredInUse, onRun, title = "Run it for real", onClose, stickyFooter = false }: CacheLabProps) {
  const reduced = useReducedMotion();
  const base = labInput(traffic, null, seed, initial);
  const [policy, setPolicy] = useState<Policy>(base.policy);
  const [capacity, setCapacity] = useState(base.capacity);
  const { state, run, start } = useCacheRun(POINTS);
  const input = useMemo(() => labInput(traffic, null, seed, { capacity, policy }), [traffic, seed, capacity, policy]);
  const sizes = useMemo(() => cacheSizes(traffic.keyspace), [traffic.keyspace]);
  const nums = useMemo(() => (run ? { rate: run.trace.result.hitRate, hits: run.trace.result.hits, ev: run.trace.evictionsSoFar.at(-1) ?? 0 } : null), [run]);
  const before = usePrevious(nums);

  // Re-run shortly after a control settles; the three policies run together for the comparison.
  useEffect(() => {
    const t = setTimeout(() => start([input, ...POLICIES.filter((p) => p !== input.policy).map((p) => ({ ...input, policy: p }))]), 120);
    return () => clearTimeout(t);
  }, [input, start]);

  useEffect(() => {
    if (run) onRun?.(run);
  }, [run, onRun]);

  const frame = usePlayback(run, reduced);
  const measured = run?.trace.result.hitRate;
  const settled = run && frame >= POINTS;

  return (
    <section aria-label="Cache lab" data-lab="cache" className="@container min-w-0 rounded-[10px] border border-grid-major bg-paper">
      <header className="flex items-start justify-between gap-3 border-b border-grid-major px-4 py-3">
        <div>
          <h3 className="t-title text-ink">{title}</h3>
          <p className="t-caption">The real algorithm, on your machine; not real Redis.</p>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close the lab" className="-me-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:text-ink">
            <span aria-hidden className="text-2xl leading-none">×</span>
          </button>
        )}
      </header>

      <div className="grid gap-5 p-4 @3xl:grid-cols-[minmax(15rem,18rem)_minmax(0,1fr)]">
        <div data-lab-controls className="grid min-w-0 content-start gap-4">
          <Choice label="Eviction policy" value={policy} onChange={setPolicy} options={POLICIES.map((p) => ({ value: p, label: POLICY_NAME[p] }))} hint={POLICY_WHY[policy]} />
          <ValueStepper
            label="Cache size"
            values={sizes}
            value={capacity}
            show={(v) => `${nf.format(v)} keys`}
            parse={(t) => {
              const n = Math.round(Number(t.replace(/[^0-9.]/g, "")));
              return Number.isFinite(n) && n >= 1 ? Math.min(traffic.keyspace, n) : null;
            }}
            onChange={setCapacity}
            hint={`${pctOf(capacity, traffic.keyspace)} of the ${nf.format(traffic.keyspace)} keys in the traffic. Type a size, or step.`}
          />
          <Traffic traffic={traffic} />
        </div>

        <div data-lab-stage className="grid min-w-0 content-start gap-4" aria-busy={state.status === "running"}>
          {state.status === "dead" || state.status === "error" ? (
            <p role="alert" className="t-ui rounded-lg border border-bad/30 bg-paper p-3 text-bad">{state.message}</p>
          ) : (
            <>
              <Strip run={run} frame={frame} />
              <HitLine run={run} frame={frame} modelRate={modelRate} target={target} />
              <Counters run={run} frame={frame} before={before} />
            </>
          )}
        </div>
      </div>

      {/* The footer stands from the start, so "Use measured" is in view before the run settles and
          nothing jumps when it does. */}
      {(onUseMeasured || (run && settled)) && (
        <footer className={`${stickyFooter ? "sticky bottom-0 " : ""}grid gap-3 rounded-b-[10px] border-t border-grid-major bg-paper px-4 py-3 md:grid-cols-[1fr_auto] md:items-center`}>
          <div aria-live="polite">
            {run && settled && measured !== undefined ? (
              <>
                <p className="t-ui text-ink">{modelRate !== null ? compareLine(modelRate, measured, run.input) : `Measured ${pct(measured)} with ${nf.format(run.input.capacity)} keys and ${POLICY_NAME[run.input.policy]}.`}</p>
                <Others run={run} />
              </>
            ) : (
              <p className="t-ui text-muted">Measuring the hit rate…</p>
            )}
          </div>
          {onUseMeasured && (
            <button type="button" onClick={() => run && measured !== undefined && onUseMeasured(run.input, measured)} disabled={measuredInUse || !(run && settled && measured !== undefined)} className={primary()}>
              {measuredInUse ? "Measured rate in use" : run && settled && measured !== undefined ? `Use measured (${pct(measured)})` : "Use measured"}
            </button>
          )}
        </footer>
      )}
    </section>
  );
}

const pctOf = (a: number, b: number) => {
  const p = (a / b) * 100;
  return `${p >= 10 ? Math.round(p) : p >= 1 ? p.toFixed(1) : p.toFixed(2)}%`;
};

function Traffic({ traffic }: { traffic: CacheTraffic }) {
  return (
    <dl className="t-caption grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-grid-fine pt-3">
      <dt>Traffic</dt>
      <dd className="text-ink">{nf.format(200_000)} reads, seeded</dd>
      <dt>Popularity</dt>
      <dd className="text-ink">{traffic.skew === 0 ? "Even: every key alike" : `Zipf, skew ${traffic.skew}: ${ZIPF_GLOSS}`}</dd>
      <dt>Shifts</dt>
      <dd className="text-ink">{traffic.shiftEvery ? `New popular keys every ${nf.format(traffic.shiftEvery)} reads` : "None: the same keys stay popular"}</dd>
    </dl>
  );
}

// Plays the trace back over about a second; with reduced motion it shows the end at once.
function usePlayback(run: CacheRun | null, reduced: boolean) {
  const [frame, setFrame] = useState(0);
  const raf = useRef(0);
  useEffect(() => {
    if (!run) return;
    if (reduced) return setFrame(POINTS);
    const t0 = performance.now();
    const tick = (t: number) => {
      const f = Math.min(POINTS, Math.floor(((t - t0) / PLAY_MS) * POINTS) + 1);
      setFrame(f);
      if (f < POINTS) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [run, reduced]);
  return frame;
}

// The latest 48 requests of the window being played: hits lit, misses dark.
function Strip({ run, frame }: { run: CacheRun | null; frame: number }) {
  const w = Math.max(0, Math.min(POINTS, frame) - 1);
  const cells = run ? run.trace.strips.subarray(w * STRIP, (w + 1) * STRIP) : null;
  return (
    <div>
      <p className="t-label mb-2 flex justify-between text-ink">
        <span>Latest reads</span>
        <span className="t-caption">
          <span className="me-1 inline-block size-2.5 rounded-[2px] bg-accent align-middle" />hit
          <span className="ms-3 me-1 inline-block size-2.5 rounded-[2px] bg-grid-major align-middle" />miss
        </span>
      </p>
      <div className="grid grid-cols-[repeat(24,minmax(0,1fr))] gap-[3px] @md:grid-cols-[repeat(48,minmax(0,1fr))]" aria-hidden>
        {Array.from({ length: STRIP }, (_, i) => (
          <span key={i} className={`h-5 rounded-[2px] transition-colors duration-150 ${cells ? (cells[i] ? "bg-accent" : "bg-grid-major") : "animate-pulse bg-grid-fine"}`} />
        ))}
      </div>
    </div>
  );
}

// Hit rate per window. The first half warms the cache and is not scored.
function HitLine({ run, frame, modelRate, target }: { run: CacheRun | null; frame: number; modelRate: number | null; target?: number }) {
  const W = 600;
  const H = 150;
  const y = (r: number) => H - 8 - r * (H - 16);
  const pts = run ? run.trace.windowHitRate.slice(0, frame) : [];
  const step = W / (POINTS - 1);
  const d = pts.map((r, i) => `${i ? "L" : "M"}${(i * step).toFixed(1)},${y(r).toFixed(1)}`).join("");
  const measured = run?.trace.result.hitRate;
  return (
    <figure className="m-0">
      <figcaption className="t-label mb-2 flex justify-between text-ink">
        <span>Hit rate as it runs</span>
        <span className="flex gap-3">
          {target !== undefined && <span className="t-caption"><span className="me-1 inline-block w-4 border-t-2 border-dashed border-ink align-middle" />{`target ${pct(target)}`}</span>}
          {modelRate !== null && <span className="t-caption"><span className="me-1 inline-block w-4 border-t-2 border-dashed border-gold align-middle" />model&rsquo;s {pct(modelRate)}</span>}
        </span>
      </figcaption>
      {/* The plot stretches to the panel's width; its labels are HTML so they never stretch with it. */}
      <div className="relative pe-10">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-36 w-full" role="img" aria-label={measured !== undefined ? `Hit rate settles at ${pct(measured)}` : "Running"}>
          <rect x={0} y={0} width={W / 2} height={H} className="fill-grid-fine/60" />
          {[0, 0.5, 1].map((r) => <line key={r} x1={0} x2={W} y1={y(r)} y2={y(r)} className="stroke-grid-major" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
          {target !== undefined && <line data-target-line x1={0} x2={W} y1={y(target)} y2={y(target)} className="stroke-ink" strokeWidth={1.5} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />}
          {modelRate !== null && <line x1={0} x2={W} y1={y(modelRate)} y2={y(modelRate)} className="stroke-gold" strokeWidth={2} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />}
          <path d={d} fill="none" className="stroke-accent" strokeWidth={2.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          {frame >= POINTS && measured !== undefined && <line x1={W / 2} x2={W} y1={y(measured)} y2={y(measured)} className="stroke-ink" strokeWidth={1} strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />}
        </svg>
        <span className="t-caption absolute start-1.5 top-1 text-[11px]">warm-up, not scored</span>
        {[0, 0.5, 1].map((r) => (
          <span key={r} aria-hidden className="t-caption absolute end-0 -translate-y-1/2 text-[11px] tabular-nums" style={{ top: `${(y(r) / H) * 100}%` }}>{pct(r)}</span>
        ))}
      </div>
    </figure>
  );
}

function Counters({ run, frame, before }: { run: CacheRun | null; frame: number; before: { rate: number; hits: number; ev: number } | null }) {
  const i = Math.max(0, Math.min(POINTS, frame) - 1);
  const ev = run ? (run.trace.evictionsSoFar[i] ?? 0) : 0;
  const done = run && frame >= POINTS;
  const n = (v: number) => nf.format(v);
  return (
    <dl data-lab-tiles className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-2">
      <Tile label="Hit rate" hint="Reads the cache answered, after the warm-up." value={done ? pct(run.trace.result.hitRate) : "…"} now={done ? run.trace.result.hitRate : undefined} before={before?.rate} better="higher" format={pct} />
      <Tile label="Hits counted" hint="Reads that never reached the database." value={done ? n(run.trace.result.hits) : "…"} now={done ? run.trace.result.hits : undefined} before={before?.hits} better="higher" format={n} />
      <Tile label="Evictions" hint="Keys thrown out to make room." value={run ? n(ev) : "…"} now={done ? ev : undefined} before={before?.ev} better="lower" format={n} />
    </dl>
  );
}

// The other two policies on the same stream and size, so the choice is visible without re-running.
function Others({ run }: { run: CacheRun }) {
  const rows = [{ input: run.input, result: run.trace.result }, ...run.others].sort((a, b) => POLICIES.indexOf(a.input.policy) - POLICIES.indexOf(b.input.policy));
  return (
    <p className="t-caption mt-1">
      Same traffic and size:{" "}
      {rows.map((r, i) => (
        <span key={r.input.policy} className={r.input.policy === run.input.policy ? "font-semibold text-ink" : undefined}>
          {i ? " · " : ""}
          {POLICY_NAME[r.input.policy]} {pct(r.result.hitRate)}
        </span>
      ))}
    </p>
  );
}
