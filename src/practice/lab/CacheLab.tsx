"use client";
// The cache lab panel. A real LRU, LFU or FIFO cache replays a seeded key stream. Guided (free play
// and practice), it asks one plain question first: the learner guesses the hit rate, presses Run, and
// reads the answer in words before the chart. Then they change one thing at a time and see it against
// the run before. Every number is a seeded count, so it reads the same on every machine.
import { useEffect, useMemo, useRef, useState } from "react";
import { POLICIES, STRIP, type CacheInput, type Policy } from "@/src/labs/cache";
import { glossOf } from "@/src/labs/glossary";
import { compareLine, LAB_REQUESTS, labInput, type CacheTraffic } from "@/src/labs/measured";
import { guessLine, hitWords, pct } from "@/src/labs/words";
import { useReducedMotion } from "@/src/scenario/useReducedMotion";
import Counter from "@/src/ui/bits/Counter";
import ElasticSlider from "@/src/ui/bits/ElasticSlider";
import { primary } from "@/src/ui/Button";
import { Choice, Tile, usePrevious, ValueStepper } from "./controls";
import { HitChart, type HitMark } from "./HitChart";
import { Jargon } from "./Jargon";
import { useCacheRun, type CacheRun } from "./useCacheRun";

const POINTS = 60;
// What a Zipf skew means to someone who has not met the word.
export const ZIPF_GLOSS = glossOf("Zipf");
const PLAY_MS = 1100;
const nf = new Intl.NumberFormat("en-GB");

export const POLICY_NAME: Record<Policy, string> = { lru: "LRU", lfu: "LFU", fifo: "FIFO" };
const POLICY_WHY: Record<Policy, string> = {
  lru: "Evicts the key read longest ago.",
  lfu: "Evicts the key read least often. Counts never fade.",
  fifo: "Evicts the key added first, however often it is read.",
};

// Popularity, shifts and seed sit under "More settings": they change the traffic, not the cache.
const SKEWS = [0, 0.6, 0.8, 1, 1.2, 1.5];
const SHIFTS = [0, 20_000, 50_000, 100_000];
const SEEDS = [1, 2, 3, 4, 5];

// Sizes the slider walks: 1, 1.5, 2, 3, 5 and 7 in each power of ten, so a cache of 10 keys and one
// of 100,000 are both a short drag away. Any exact size can be typed.
export function cacheSizes(keyspace: number): number[] {
  const out: number[] = [];
  for (let p = 1; p <= keyspace; p *= 10) for (const m of [1, 1.5, 2, 3, 5, 7]) if (m * p <= keyspace) out.push(m * p);
  if (out.at(-1) !== keyspace) out.push(keyspace);
  return out;
}
const nearest = (sizes: number[], v: number) => sizes.reduce((b, s, i) => (Math.abs(s - v) < Math.abs(sizes[b] - v) ? i : b), 0);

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
  guided?: boolean; // ask for a guess before the first run; a challenge's brief is its own question
};

export function CacheLab({ traffic: given, initial, seed: givenSeed = 1, modelRate = null, target, onUseMeasured, measuredInUse, onRun, title = "Run it for real", onClose, stickyFooter = false, guided = target === undefined }: CacheLabProps) {
  const reduced = useReducedMotion();
  const base = labInput(given, null, givenSeed, initial);
  const [policy, setPolicy] = useState<Policy>(base.policy);
  const [capacity, setCapacity] = useState(base.capacity);
  const [over, setOver] = useState<{ skew?: number; shiftEvery?: number; seed?: number }>({});
  const [guess, setGuess] = useState(50);
  const [started, setStarted] = useState(!guided);
  const traffic = useMemo(() => ({ ...given, skew: over.skew ?? given.skew, shiftEvery: over.shiftEvery === undefined ? given.shiftEvery : over.shiftEvery || undefined }), [given, over.skew, over.shiftEvery]);
  const seed = over.seed ?? givenSeed;
  const { state, run, start } = useCacheRun(POINTS);
  const input = useMemo(() => labInput(traffic, null, seed, { capacity, policy }), [traffic, seed, capacity, policy]);
  const sizes = useMemo(() => cacheSizes(traffic.keyspace), [traffic.keyspace]);
  const nums = useMemo(() => (run ? { rate: run.trace.result.hitRate, db: run.trace.result.measured - run.trace.result.hits, ev: run.trace.evictionsSoFar.at(-1) ?? 0 } : null), [run]);
  const before = usePrevious(nums);
  const lastRun = usePreviousRun(run);

  // Once running, re-run shortly after a control settles; the three policies run together for the comparison.
  useEffect(() => {
    if (!started) return;
    const t = setTimeout(() => start([input, ...POLICIES.filter((p) => p !== input.policy).map((p) => ({ ...input, policy: p }))]), 120);
    return () => clearTimeout(t);
  }, [input, start, started]);

  useEffect(() => {
    if (run) onRun?.(run);
  }, [run, onRun]);

  const frame = usePlayback(run, reduced);
  const measured = run?.trace.result.hitRate;
  const settled = !!run && frame >= POINTS;
  const share = pctOf(capacity, traffic.keyspace);

  const marks: HitMark[] = [];
  if (target !== undefined) marks.push({ kind: "target", rate: target, label: `target ${pct(target)}` });
  if (modelRate !== null) marks.push({ kind: "model", rate: modelRate, label: `model assumes ${pct(modelRate)}` });
  if (guided) marks.push({ kind: "guess", rate: guess / 100, label: `your guess ${guess}%` });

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
        <div data-lab-controls className="grid min-w-0 content-start gap-5">
          {!started ? (
            <div className="grid gap-4">
              <p className="t-body text-ink">
                Your cache holds {share} of the {nf.format(traffic.keyspace)} keys. How many reads will it answer?
                {modelRate !== null && <span className="text-muted"> The model assumes {pct(modelRate)}.</span>}
              </p>
              <div className="grid gap-1.5">
                <p className="t-label text-ink" aria-hidden>Your guess</p>
                <ElasticSlider value={guess} onChange={(v) => setGuess(Math.round(v))} maxValue={100} isStepped stepSize={1} formatValue={(v) => `${Math.round(v)}%`} ariaLabel="Your guess at the hit rate" bounce={reduced ? 0 : 0.5} maxStretch={reduced ? 0 : 50} className="w-full" />
              </div>
              <button type="button" onClick={() => setStarted(true)} className={primary()}>Run it</button>
            </div>
          ) : (
            <>
              <p className="t-label text-ink">{guided ? "Now change one thing" : "Change one thing"}</p>
              <SizeControl sizes={sizes} value={capacity} keyspace={traffic.keyspace} onChange={setCapacity} reduced={reduced} />
              <Choice label="Eviction policy" value={policy} onChange={setPolicy} options={POLICIES.map((p) => ({ value: p, label: POLICY_NAME[p] }))} hint={POLICY_WHY[policy]} />
            </>
          )}
          <details className="group border-t border-grid-fine pt-3">
            <summary className="t-label flex min-h-11 cursor-pointer list-none items-center justify-between text-ink">
              More settings
              <span aria-hidden className="text-muted transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none">⌄</span>
            </summary>
            <div className="mt-2 grid gap-4">
              <Traffic traffic={traffic} />
              <ValueStepper label="Popularity skew" values={SKEWS} value={traffic.skew} show={(v) => (v === 0 ? "Even" : `Zipf ${v}`)} onChange={(v) => setOver((o) => ({ ...o, skew: v }))} hint="Higher: the hot keys take a bigger share of the reads." />
              <ValueStepper label="Shifts" values={SHIFTS} value={traffic.shiftEvery ?? 0} show={(v) => (v ? `Every ${nf.format(v)} reads` : "None")} onChange={(v) => setOver((o) => ({ ...o, shiftEvery: v }))} hint="How often a new set of keys becomes popular." />
              <ValueStepper label="Seed" values={SEEDS} value={seed} show={(v) => `${v}`} onChange={(v) => setOver((o) => ({ ...o, seed: v }))} hint="Another seed draws the same kind of traffic with different keys." />
            </div>
          </details>
        </div>

        <div data-lab-stage className="grid min-w-0 content-start gap-4" aria-busy={state.status === "running"}>
          {state.status === "dead" || state.status === "error" ? (
            <p role="alert" className="t-ui rounded-lg border border-bad/30 bg-paper p-3 text-bad">{state.message}</p>
          ) : (
            <>
              <Answer run={run} settled={settled} started={started} guided={guided} guess={guess / 100} last={lastRun} reduced={reduced} />
              <HitChart rates={run ? run.trace.windowHitRate : []} total={run ? frame : 0} points={POINTS} requests={LAB_REQUESTS} marks={marks} measured={settled ? measured : undefined} />
              <Strip run={run} frame={frame} />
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
              <p className="t-ui text-muted">{started ? "Measuring the hit rate…" : "Make your guess, then run it."}</p>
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

// The run before this one, so the answer can say what the last change did.
function usePreviousRun(run: CacheRun | null) {
  const last = useRef<CacheRun | null>(null);
  const shown = useRef<CacheRun | null>(null);
  if (run !== shown.current) {
    last.current = shown.current;
    shown.current = run;
  }
  return last.current;
}

// The cache size: an elastic slider over the listed sizes for a quick drag, and a box for an exact one.
function SizeControl({ sizes, value, keyspace, onChange, reduced }: { sizes: number[]; value: number; keyspace: number; onChange: (v: number) => void; reduced: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = Math.round(Number(draft.replace(/[^0-9.]/g, "")));
    setDraft(null);
    if (Number.isFinite(n) && n >= 1) onChange(Math.min(keyspace, n));
  };
  return (
    <div className="grid gap-1.5">
      <p className="t-label text-ink" aria-hidden>Cache size</p>
      <ElasticSlider value={nearest(sizes, value)} onChange={(i) => onChange(sizes[Math.round(i)])} maxValue={sizes.length - 1} isStepped stepSize={1} formatValue={() => `${nf.format(value)} keys`} ariaLabel="Cache size" bounce={reduced ? 0 : 0.5} maxStretch={reduced ? 0 : 50} className="w-full" />
      <label className="t-caption flex items-center gap-2">
        <span>Or type an exact size</span>
        <input inputMode="numeric" aria-label="Exact cache size" value={draft ?? nf.format(value)} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} className="num min-h-9 w-0 min-w-0 flex-1 rounded-md border border-grid-major bg-paper px-2 text-base text-ink sm:text-sm" />
      </label>
      <p className="t-caption">{pctOf(value, keyspace)} of the {nf.format(keyspace)} keys in the traffic.</p>
    </div>
  );
}

// The answer in words, first: the hit rate as a headline, a plain sentence, the guess against it, and
// what the last change did.
function Answer({ run, settled, started, guided, guess, last, reduced }: { run: CacheRun | null; settled: boolean; started: boolean; guided: boolean; guess: number; last: CacheRun | null; reduced: boolean }) {
  if (!started) return <p className="t-ui text-muted">Guess, then press Run: the answer comes here in words first, then the chart.</p>;
  if (!run || !settled) return <p className="t-ui text-muted" aria-live="polite">Replaying {nf.format(LAB_REQUESTS)} reads…</p>;
  const r = run.trace.result.hitRate;
  const was = last?.trace.result.hitRate;
  const changed = last && (last.input.capacity !== run.input.capacity || last.input.policy !== run.input.policy || last.input.skew !== run.input.skew || last.input.shiftEvery !== run.input.shiftEvery || last.input.seed !== run.input.seed);
  return (
    <div className="grid gap-1" aria-live="polite">
      <p className="flex items-baseline gap-1 text-ink">
        <span className="sr-only">{pct(r)}</span>
        <span aria-hidden className="inline-flex items-baseline">
          <Counter value={Math.round(r * 100)} fontSize={40} fontWeight={600} textColor="var(--color-ink, #171717)" tabular intro={false} motionBlur={false} duration={reduced ? 0 : 0.6} bounce={0} />
          <span className="text-2xl font-semibold">%</span>
        </span>
        <span className="t-caption ms-2"><Jargon term="hit rate" /></span>
      </p>
      <p className="t-body text-ink">{hitWords(r)}</p>
      {guided && <p className="t-ui text-muted">{guessLine(guess, r)}</p>}
      {changed && was !== undefined && (
        <p className="t-ui text-muted">
          Last run: {pct(was)} with {nf.format(last.input.capacity)} keys and {POLICY_NAME[last.input.policy]}.{" "}
          <span className={r > was ? "text-good" : r < was ? "text-bad" : ""}>{r === was ? "No change." : `${r > was ? "Up" : "Down"} ${Math.abs(Math.round(r * 100) - Math.round(was * 100))} points.`}</span>
        </p>
      )}
    </div>
  );
}

function Traffic({ traffic }: { traffic: CacheTraffic }) {
  return (
    <dl className="t-caption grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
      <dt>Traffic</dt>
      <dd className="text-ink">{nf.format(LAB_REQUESTS)} reads, seeded</dd>
      <dt>Popularity</dt>
      <dd className="text-ink">{traffic.skew === 0 ? "Even: every key alike" : <><Jargon term="Zipf">Zipf</Jargon>{`, skew ${traffic.skew}: ${ZIPF_GLOSS}`}</>}</dd>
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
      <p className="t-label mb-2 flex flex-wrap justify-between gap-x-3 text-ink">
        <span>Latest reads</span>
        <span className="t-caption">
          <span className="me-1 inline-block size-2.5 rounded-[2px] bg-accent align-middle" />hit: from the cache
          <span className="ms-3 me-1 inline-block size-2.5 rounded-[2px] bg-grid-major align-middle" />miss: to the database
        </span>
      </p>
      <div className="grid grid-cols-[repeat(24,minmax(0,1fr))] gap-[3px] @md:grid-cols-[repeat(48,minmax(0,1fr))]" aria-hidden>
        {Array.from({ length: STRIP }, (_, i) => (
          <span key={i} className={`h-4 rounded-[2px] transition-colors duration-150 motion-reduce:transition-none ${cells ? (cells[i] ? "bg-accent" : "bg-grid-major") : "bg-grid-fine"}`} />
        ))}
      </div>
    </div>
  );
}

// Three numbers that matter: the hit rate, the reads still reaching the database, and the evictions.
function Counters({ run, frame, before }: { run: CacheRun | null; frame: number; before: { rate: number; db: number; ev: number } | null }) {
  const i = Math.max(0, Math.min(POINTS, frame) - 1);
  const ev = run ? (run.trace.evictionsSoFar[i] ?? 0) : 0;
  const done = run && frame >= POINTS;
  const db = run ? run.trace.result.measured - run.trace.result.hits : 0;
  const n = (v: number) => nf.format(v);
  return (
    <dl data-lab-tiles className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] gap-2">
      <Tile label="Hit rate" hint="Reads the cache answered, after the warm-up." value={done ? pct(run.trace.result.hitRate) : "…"} now={done ? run.trace.result.hitRate : undefined} before={before?.rate} better="higher" format={pct} />
      <Tile label="Reads to the database" hint="Misses after the warm-up: the load your database still takes." value={done ? n(db) : "…"} now={done ? db : undefined} before={before?.db} better="lower" format={n} />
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
