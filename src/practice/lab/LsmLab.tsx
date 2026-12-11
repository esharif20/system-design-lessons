"use client";
// The LSM lab panel (GH-88): a small, real log-structured engine replays a seeded workload. The run
// plays back flush by flush and merge by merge: the memtable fills and drops into L0, merges sink
// their inputs into one bigger SSTable a level down, and at the end one get walks the SSTables,
// showing which filters ruled it out and which blocks it read. Every number is a seeded count.
import { useEffect, useMemo, useRef, useState } from "react";
import type { LsmSettings } from "@/src/contracts";
import type { LsmConfig, LsmCounters, LsmEvent, LsmResult, LsmWorkload, Lookup, ProbeStep, RunShape } from "@/src/labs/lsm";
import { toConfig } from "@/src/labs/lsmGrade";
import { useReducedMotion } from "@/src/scenario/useReducedMotion";
import { ampGuessLine, ampWords } from "@/src/labs/words";
import ElasticSlider from "@/src/ui/bits/ElasticSlider";
import { ZIPF_GLOSS } from "./CacheLab";
import { Jargon } from "./Jargon";
import { Question } from "./Question";
import { Choice, Tile, Toggle, usePrevious, ValueStepper } from "./controls";
import { useLsmRun, type LsmRun } from "./useLsmRun";

const POINTS = 40;
const PLAY_MS = 7000; // the whole workload, start to end
const PROBE_MS = 260; // per SSTable a get checks
const GHOST_MS = 420; // a merged-away SSTable stays this long, sinking, so the merge can be seen
const nf = new Intl.NumberFormat("en-GB");
const x2 = (v: number) => (v >= 10 ? v.toFixed(1) : v.toFixed(2));
export const bytes = (b: number) => (b >= 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : `${Math.round(b)} B`);

export type LsmControl = "engine" | "compaction" | "memtableKeys" | "bitsPerKey" | "compactionRate" | "pageBytes";

// Our example values, not the book's.
const MEMTABLE = [250, 500, 1000, 2000, 4000] as const;
const BITS = [0, 2, 4, 6, 8, 10, 12, 16, 20] as const;
const RATES = [1, 2, 3, 4, 6, 8, 12, 16, null] as const;
const PAGES = [4096, 8192, 16384] as const;

// `guided`: ask for a guess at the write amplification before the first run (free play).
export function LsmLab({ workload, start, controls, onRun, title = "Run it for real", onClose, guided = false }: { workload: LsmWorkload; start: LsmSettings; controls: LsmControl[]; onRun?: (settings: LsmSettings, counters: LsmCounters) => void; title?: string; onClose?: () => void; guided?: boolean }) {
  const reduced = useReducedMotion();
  const [settings, setSettings] = useState<LsmSettings>(start);
  const config = useMemo(() => toConfig(settings), [settings]);
  const { state, run, start: go } = useLsmRun(POINTS);
  const set = <K extends keyof LsmSettings>(k: K, v: LsmSettings[K]) => setSettings((s) => ({ ...s, [k]: v }));
  const [played, setPlayed] = useState(false);
  const [guess, setGuess] = useState(2);
  const [started, setStarted] = useState(!guided);

  // Keyed on the workload's content, so a parent passing an equal new object does not rerun it.
  const workKey = JSON.stringify(workload);
  useEffect(() => {
    if (!started) return;
    const t = setTimeout(() => go(config, JSON.parse(workKey) as LsmWorkload), 120);
    return () => clearTimeout(t);
  }, [config, workKey, go, started]);

  const last = useRef<LsmRun | null>(null);
  useEffect(() => {
    if (run && run !== last.current) {
      last.current = run;
      onRun?.(settings, run.result.counters);
    }
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps -- once per new run

  // Read against the previous run, kept here because the tiles hide while a new run replays.
  const nums = useMemo(() => (run ? numsOf(run.result.counters) : null), [run]);
  const before = usePrevious(nums);
  const btree = config.engine === "btree";
  const has = (c: LsmControl) => controls.includes(c);
  const lsmOnly = (c: LsmControl) => has(c) && !btree;

  return (
    <section aria-label="LSM lab" data-lab="lsm" className="@container min-w-0 rounded-[10px] border border-grid-major bg-paper">
      <header className="flex items-start justify-between gap-3 border-b border-grid-major px-4 py-3">
        <div>
          <h3 className="t-title text-ink">{title}</h3>
          <p className="t-caption">The real algorithm, on your machine; not RocksDB.</p>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close the lab" className="-me-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:text-ink">
            <span aria-hidden className="text-2xl leading-none">×</span>
          </button>
        )}
      </header>
      <div className="grid gap-5 p-4 @3xl:grid-cols-[minmax(15rem,18rem)_minmax(0,1fr)]">
        <div data-lab-controls className="grid min-w-0 content-start gap-4">
          {!started ? (
            <Question
              question={<>The app makes {nf.format(workload.ops)} writes and reads. For each byte it writes, how many bytes will this engine write to disk? That count is the <Jargon term="write amplification" gloss />.</>}
              guess={<ElasticSlider value={guess} onChange={(v) => setGuess(Math.round(v * 2) / 2)} startingValue={1} maxValue={20} isStepped stepSize={0.5} formatValue={(v) => `${v}×`} ariaLabel="Your guess at the write amplification" bounce={reduced ? 0 : 0.5} maxStretch={reduced ? 0 : 50} className="w-full" />}
              onRun={() => setStarted(true)}
            />
          ) : <>
          {has("engine") && <Choice label="Storage engine" value={config.engine} onChange={(v) => set("engine", v)} options={[{ value: "lsm", label: "LSM-tree" }, { value: "btree", label: "B-tree" }]} hint={btree ? "Overwrites pages in place." : "Appends, then merges in the background."} />}
          {lsmOnly("compaction") && <Choice label="Compaction" value={config.compaction} onChange={(v) => set("compaction", v)} options={[{ value: "tiered", label: "Size-tiered" }, { value: "levelled", label: "Levelled" }]} hint={config.compaction === "tiered" ? `Waits for ${config.fanout} similar-sized SSTables, then merges them into one.` : `Keeps one sorted run per level, each level about ${config.fanout} times the last.`} />}
          {lsmOnly("memtableKeys") && <ValueStepper label="Memtable size" values={MEMTABLE} value={config.memtableKeys} show={(v) => `${nf.format(v)} keys`} onChange={(v) => set("memtableKeys", v)} hint={<><Jargon term="memtable" />: writes held in memory before they are flushed to an <Jargon term="SSTable" />.</>} />}
          {lsmOnly("bitsPerKey") && <ValueStepper label="Bloom filter" values={BITS} value={config.bitsPerKey} show={(v) => (v ? `${v} bits a key` : "None")} onChange={(v) => set("bitsPerKey", v)} hint={<>Memory per key in each SSTable&rsquo;s <Jargon term="bloom filter" />. More bits, fewer false maybes.</>} />}
          {has("pageBytes") && btree && <ValueStepper label="Page size" values={PAGES} value={config.pageBytes} show={(v) => `${v / 1024} KB`} onChange={(v) => set("pageBytes", v)} hint="A B-tree rewrites one whole page for each update." />}
          </>}
          <details className="group border-t border-grid-fine pt-3">
            <summary className="t-label flex min-h-11 cursor-pointer list-none items-center justify-between text-ink">
              More settings
              <span aria-hidden className="text-muted transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none">⌄</span>
            </summary>
            <div className="mt-2 grid gap-4">
              <Workload w={workload} />
              {started && lsmOnly("compactionRate") && <ValueStepper label="Compaction bandwidth" values={RATES} value={settings.compactionRate ?? null} show={(v) => (v === null ? "Unlimited" : `${v}× the write rate`)} onChange={(v) => set("compactionRate", v)} hint="Bytes compaction may write for each byte the application writes." />}
            </div>
          </details>
        </div>
        <div data-lab-stage className="grid min-w-0 content-start gap-4" aria-busy={state.status === "running"}>
          {state.status === "dead" || state.status === "error" ? (
            <p role="alert" className="t-ui rounded-lg border border-bad/30 p-3 text-bad">{state.message}</p>
          ) : !started ? (
            <p className="t-ui text-muted">Guess, then press Run: the answer comes here in words first, then the files as they flush and merge.</p>
          ) : run?.config.engine === "btree" ? (
            <Btree run={run} />
          ) : run ? (
            <Replay key={runKey(run)} run={run} ops={workload.ops} reduced={reduced} onEnd={setPlayed} />
          ) : (
            <p className="t-ui text-muted">Running the workload…</p>
          )}
          {started && guided && run && (played || run.config.engine === "btree") && (
            <div className="grid gap-1 border-t border-grid-fine pt-3" aria-live="polite">
              <p className="t-body text-ink">{ampWords(run.result.counters.writeAmp)}</p>
              <p className="t-ui text-muted">{ampGuessLine(guess, run.result.counters.writeAmp)}</p>
            </div>
          )}
          {/* The cards keep their place while a run replays, so the panel does not jump when it ends. */}
          {state.status !== "dead" && state.status !== "error" && (run && (played || run.config.engine === "btree") ? <Counters k={run.result.counters} nums={nums} before={before} engine={run.config.engine} /> : <Counters k={null} nums={null} before={null} engine={config.engine} />)}
        </div>
      </div>
    </section>
  );
}

// A fresh key per run, so each run's replay starts from the beginning.
let count = 0;
const ids = new WeakMap<LsmRun, number>();
const runKey = (r: LsmRun) => ids.get(r) ?? (ids.set(r, ++count), count);

function Workload({ w }: { w: LsmWorkload }) {
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return (
    <dl className="t-caption grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-grid-fine pt-3">
      <dt>Operations</dt>
      <dd className="text-ink">{nf.format(w.ops)}, seeded</dd>
      <dt>Writes</dt>
      <dd className="text-ink">{pct(w.writeShare)}{w.deleteShare ? `, ${pct(w.deleteShare)} of them deletes` : ""}</dd>
      <dt>Reads</dt>
      <dd className="text-ink">{pct(1 - w.writeShare)}{w.absentShare ? `, ${pct(w.absentShare)} for keys never written` : ""}</dd>
      <dt>Keys</dt>
      <dd className="text-ink">{nf.format(w.keyspace)}, {w.skew ? `Zipf skew ${w.skew}: ${ZIPF_GLOSS}` : "all equally likely"}</dd>
    </dl>
  );
}

// --- Replay -----------------------------------------------------------------------------------------

type Shown = RunShape & { leaving?: boolean };

// The SSTables as of `op`, rebuilt from the event log. Those merged away in the last GHOST_MS of
// playback stay, marked leaving, so the merge can be drawn.
export function shapeAt(events: LsmEvent[], op: number, msPerOp: number): { runs: Shown[]; lastFlush: number; nextFlush: number } {
  const live = new Map<number, Shown>();
  let lastFlush = 0;
  let nextFlush = Infinity;
  for (const e of events) {
    if (e.op > op) {
      if (e.kind === "flush") {
        nextFlush = e.op;
        break;
      }
      continue;
    }
    if (e.kind === "flush") lastFlush = e.op;
    else
      for (const id of e.inputs) {
        const r = live.get(id);
        if (!r) continue;
        if ((op - e.op) * msPerOp < GHOST_MS) live.set(id, { ...r, leaving: true });
        else live.delete(id);
      }
    if (e.out) live.set(e.out.id, e.out);
  }
  return { runs: [...live.values()], lastFlush, nextFlush };
}

function Replay({ run, ops, reduced, onEnd }: { run: LsmRun; ops: number; reduced: boolean; onEnd: (done: boolean) => void }) {
  const r = run.result;
  const events = r.events;
  const [op, setOp] = useState(reduced ? ops : 0);
  const raf = useRef(0);
  const msPerOp = PLAY_MS / ops;

  useEffect(() => {
    onEnd(reduced);
    if (reduced) return;
    const t0 = performance.now();
    const tick = (t: number) => {
      const next = Math.min(ops, Math.round(((t - t0) / PLAY_MS) * ops));
      setOp(next);
      if (next < ops) raf.current = requestAnimationFrame(tick);
      else onEnd(true);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [ops, reduced]); // eslint-disable-line react-hooks/exhaustive-deps -- one playback per mount

  const done = op >= ops;
  // The deepest level the run reached and its biggest SSTable fix the rows and the width scale for
  // the whole playback, so nothing jumps as it plays.
  const { depth, scale } = useMemo(() => {
    const all = events ? events.flatMap((e) => (e.out ? [e.out] : [])) : r.frames.flatMap((f) => f.runs);
    return { depth: Math.max(0, ...all.map((x) => x.level)), scale: Math.max(1, ...all.map((x) => x.bytes)) };
  }, [events, r.frames]);

  const shape = useMemo((): { runs: Shown[]; lastFlush: number; nextFlush: number } => {
    if (events) return shapeAt(events, done ? Infinity : op, reduced ? 0 : msPerOp);
    const f = r.frames[Math.max(0, Math.min(r.frames.length - 1, Math.ceil((op / ops) * r.frames.length) - 1))];
    return { runs: f?.runs ?? [], lastFlush: 0, nextFlush: Infinity };
  }, [events, op, done, msPerOp, reduced, r.frames, ops]);

  const fill = done ? null : Number.isFinite(shape.nextFlush) ? (op - shape.lastFlush) / Math.max(1, shape.nextFlush - shape.lastFlush) : 0;
  const levels = Array.from({ length: depth + 1 }, (_, l) => shape.runs.filter((x) => x.level === l).sort((a, b) => b.id - a.id));
  const bloom = run.config.bitsPerKey > 0;
  const [probe, setProbe] = useState<{ l: Lookup; step: number } | null>(null);

  return (
    <>
      <figure className="m-0 grid gap-2">
        <figcaption className="t-label flex flex-wrap items-baseline justify-between gap-x-3 text-ink">
          <span>SSTables by level</span>
          <span className="t-caption num">{nf.format(Math.min(op, ops))} of {nf.format(ops)} operations · {shape.runs.filter((x) => !x.leaving).length} SSTables</span>
        </figcaption>
        <div className="grid gap-1.5 rounded-lg border border-grid-fine bg-[#f7f9fc] p-2.5">
          <Memtable fill={fill} cap={run.config.memtableKeys} />
          {levels.map((rs, l) => (
            <div key={l} className="grid grid-cols-[2.25rem_1fr] items-center gap-2">
              <span className="t-caption num text-ink">L{l}</span>
              <div className="flex min-h-7 min-w-0 flex-wrap items-center gap-1">
                {rs.length === 0 && <span className="t-caption h-7 w-full rounded-[4px] border border-dashed border-grid-major px-2 leading-7">empty</span>}
                {rs.map((x) => <Block key={x.id} run={x} scale={scale} bloom={bloom} reduced={reduced} probe={probe ? probeOf(probe.l.steps, x.id, probe.step) : undefined} />)}
              </div>
            </div>
          ))}
        </div>
        <p className="t-caption">
          Width is size. L0 holds fresh flushes, newest on the left; each level down holds older, merged data{events ? "" : ". Too many flushes to replay one by one, so this shows snapshots"}.
        </p>
      </figure>
      <Debt frames={r.frames} upto={Math.ceil((Math.min(op, ops) / ops) * r.frames.length)} />
      {done && r.lookups.length > 0 && <LookupPanel lookups={r.lookups} bloom={bloom} reduced={reduced} onStep={(l, step) => setProbe({ l, step })} />}
    </>
  );
}

function Memtable({ fill, cap }: { fill: number | null; cap: number }) {
  return (
    <div className="grid grid-cols-[2.25rem_1fr] items-center gap-2 border-b border-dashed border-grid-major pb-1.5">
      <span className="t-caption text-ink">RAM</span>
      <div className="flex items-center gap-2">
        <div className="h-5 w-28 overflow-hidden rounded-[4px] border border-accent/50 bg-paper" title={`Memtable, flushed at ${nf.format(cap)} keys`}>
          <div className="h-full bg-accent/30" style={{ width: `${Math.round((fill ?? 0) * 100)}%` }} />
        </div>
        <span className="t-caption">memtable, flushed at {nf.format(cap)} keys</span>
      </div>
    </div>
  );
}

type Probe = ProbeStep["result"] | "now";
// What an SSTable shows at a step of the get: nothing until the get reaches it.
export const probeOf = (steps: ProbeStep[], id: number, upto: number): Probe | undefined => {
  const i = steps.findIndex((s) => s.id === id);
  if (i < 0 || i > upto) return undefined;
  return i === upto && upto < steps.length ? "now" : steps[i].result;
};

const PROBE_LOOK: Record<Probe, string> = {
  now: "outline-2 outline-ink",
  range: "",
  filter: "",
  false: "outline-2 outline-gold",
  read: "outline-2 outline-gold",
  found: "outline-2 outline-good",
};

function Block({ run, scale, bloom, reduced, probe }: { run: Shown; scale: number; bloom: boolean; reduced: boolean; probe?: Probe }) {
  // Arrivals and merges are drawn with the Web Animations API on mount, so nothing needs global CSS
  // and reduced motion skips them.
  const ref = (el: HTMLSpanElement | null) => {
    if (!el || reduced || el.dataset.drawn === (run.leaving ? "leaving" : "here") || typeof el.animate !== "function") return;
    el.dataset.drawn = run.leaving ? "leaving" : "here";
    // A merged SSTable sinks and closes its gap, so its row tightens as the output lands below.
    if (run.leaving) el.animate([{ opacity: 1, transform: "none", width: `${el.offsetWidth}px` }, { opacity: 0, transform: "translateY(12px)", width: "0px", marginInlineEnd: "-4px" }], { duration: GHOST_MS, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" });
    else el.animate([{ opacity: 0, transform: run.level === 0 ? "translateY(-22px)" : "translateY(-10px) scaleX(0.5)" }, { opacity: 1, transform: "none" }], { duration: 360, easing: "cubic-bezier(.2,.8,.2,1)" });
  };
  const pct = (run.bytes / scale) * 100;
  return (
    <span
      ref={ref}
      data-probe={probe}
      title={`SSTable ${run.id}: ${bytes(run.bytes)}`}
      className={`relative flex h-7 shrink-0 origin-left items-center overflow-hidden rounded-[4px] outline-offset-1 transition-[opacity,outline-color] duration-200 motion-reduce:transition-none ${run.leaving ? "bg-gold/70" : probe === "range" || probe === "filter" ? "bg-accent/15" : run.level === 0 ? "bg-accent/60" : "bg-accent"} ${probe ? PROBE_LOOK[probe] : ""}`}
      style={{ width: `max(10px, calc(${pct}% - 4px))` }}
    >
      {bloom && <span aria-hidden className={`h-full shrink-0 transition-[background-color,width] duration-200 motion-reduce:transition-none ${probe === "filter" ? "w-2.5 bg-good" : probe === "false" ? "w-2.5 bg-gold" : "w-1.5 bg-paper/50"}`} />}
      {pct > 14 && <span className={`num truncate px-1.5 text-[11px] ${probe === "range" || probe === "filter" ? "text-ink" : "text-paper"}`}>{bytes(run.bytes)}</span>}
    </span>
  );
}

// One get, replayed SSTable by SSTable on the final shape.
function LookupPanel({ lookups, bloom, reduced, onStep }: { lookups: Lookup[]; bloom: boolean; reduced: boolean; onStep: (l: Lookup, step: number) => void }) {
  const [which, setWhich] = useState<"absent" | "present">("absent");
  const l = lookups.find((x) => (which === "absent" ? !x.present : x.present)) ?? lookups[0];
  const [step, setStep] = useState(reduced ? Infinity : 0);
  useEffect(() => {
    if (reduced) {
      setStep(Infinity);
      return onStep(l, Infinity);
    }
    let i = 0;
    setStep(0);
    onStep(l, 0);
    const t = setInterval(() => {
      i++;
      setStep(i);
      onStep(l, i);
      if (i >= l.steps.length) clearInterval(t);
    }, PROBE_MS);
    return () => clearInterval(t);
  }, [l, reduced]); // eslint-disable-line react-hooks/exhaustive-deps -- replay when the key changes
  const n = (r: ProbeStep["result"]) => l.steps.filter((s) => s.result === r).length;
  const plural = (c: number, one: string, many = `${one}s`) => `${c} ${c === 1 ? one : many}`;
  const parts = [
    n("range") && `${plural(n("range"), "SSTable")} ruled out by key range`,
    bloom && n("filter") && (n("range") ? `${n("filter")} by a bloom filter` : `${plural(n("filter"), "SSTable")} ruled out by a bloom filter`),
    n("false") && `${plural(n("false"), "false maybe")} (a wasted read)`,
    n("read") && `${plural(n("read"), "SSTable")} read with no filter to ask`,
  ].filter(Boolean);
  return (
    <div className="grid gap-2 rounded-lg border border-grid-fine p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="t-label text-ink">Watch one get</p>
        {lookups.length > 1 && (
          <div className="w-full min-w-0 sm:w-80">
            <Toggle label="Key to look up" value={which} onChange={setWhich} options={[{ value: "absent", label: "A key never written" }, { value: "present", label: "A key that exists" }]} />
          </div>
        )}
      </div>
      <p className="t-ui text-ink" aria-live="polite">
        {l.inMemtable
          ? "Found in the memtable: no disk read at all."
          : step >= l.steps.length
            ? `${l.present ? "Found" : "Not there"} after ${plural(l.reads, "disk read")}${parts.length ? `: ${parts.join(", ")}` : ""}.`
            : `Checking SSTable ${step + 1} of ${l.steps.length}, newest first…`}
      </p>
      <p className="t-caption flex flex-wrap gap-x-4 gap-y-1">
        {bloom && <Swatch className="bg-good" label="filter said no" />}
        <Swatch className="outline-2 outline-gold" label="block read, key not there" />
        <Swatch className="outline-2 outline-good" label="block read, found" />
        <Swatch className="!bg-accent/15" label="skipped, no read" />
      </p>
    </div>
  );
}

const Swatch = ({ className, label }: { className: string; label: string }) => (
  <span className="inline-flex items-center gap-1.5">
    <span aria-hidden className={`inline-block size-3 rounded-[3px] bg-accent/60 outline-offset-1 ${className}`} />
    {label}
  </span>
);

// Compaction due but not done: a small sparkline when it ever fell behind, one line when it never did.
function Debt({ frames, upto }: { frames: LsmResult["frames"]; upto: number }) {
  const peak = Math.max(0, ...frames.map((f) => f.debtBytes));
  if (!peak) return <p className="t-caption">Compaction kept up: no merge was ever left waiting.</p>;
  const W = 300;
  const H = 32;
  const shown = frames.slice(0, Math.max(1, upto));
  const d = shown.map((f, i) => `${i ? "L" : "M"}${((i / Math.max(1, POINTS - 1)) * W).toFixed(1)},${(H - 2 - (f.debtBytes / peak) * (H - 4)).toFixed(1)}`).join("");
  const now = shown.at(-1)?.debtBytes ?? 0;
  return (
    <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 @md:grid-cols-[auto_minmax(8rem,16rem)_1fr]">
      <p className="t-label text-ink">Compaction waiting</p>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="col-span-2 row-start-2 block h-8 w-full sm:col-span-1 sm:row-start-1" role="img" aria-label={`Compaction waiting: ${bytes(now)} now, peak ${bytes(peak)}`}>
        <line x1={0} x2={W} y1={H - 2} y2={H - 2} className="stroke-grid-major" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <path d={d} fill="none" className="stroke-gold" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <p className="t-caption num justify-self-end">{bytes(now)} now · peak {bytes(peak)}</p>
    </div>
  );
}

function Btree({ run }: { run: LsmRun }) {
  const k = run.result.counters;
  const page = run.config.pageBytes;
  const rec = run.config.recordBytes;
  return (
    <div className="grid gap-3 rounded-lg border border-grid-fine p-3">
      <p className="t-label text-ink">One update to a B-tree</p>
      <div className="flex flex-wrap items-end gap-3" aria-hidden>
        <Bar width={8} className="bg-accent" label={`${rec} B change`} />
        <span className="t-caption pb-6">→</span>
        <Bar width={8} className="bg-accent/60" label={`log, ${rec} B`} />
        <span className="t-caption pb-6">+</span>
        <Bar width={Math.min(240, 8 * (page / rec) / 4)} className="bg-gold/70" label={`whole page, ${bytes(page)}`} />
      </div>
      <p className="t-ui text-ink">
        {k.btreeLevels} level{k.btreeLevels === 1 ? "" : "s"} below a cached root, so each get reads {k.btreeLevels} page{k.btreeLevels === 1 ? "" : "s"}. {nf.format(k.splits)} pages split, each writing three pages.
      </p>
      <p className="t-caption">No compaction, so nothing to fall behind; the cost is paid on every write.</p>
    </div>
  );
}

const Bar = ({ width, className, label }: { width: number; className: string; label: string }) => (
  <div className="grid gap-1 text-center">
    <span className={`mx-auto block h-7 rounded-[3px] ${className}`} style={{ width }} />
    <span className="t-caption">{label}</span>
  </div>
);

const numsOf = (k: LsmCounters): Record<string, number> => ({ wa: k.writeAmp, ra: k.readAmp, aa: k.absentReadAmp, sa: k.spaceAmp, runs: k.runs, debt: k.debtBytes, fp: k.fpRate, mem: k.bloomBytes });

// Without counts (a run still replaying) each card shows "…" in its place.
function Counters({ k, nums, before, engine }: { k: LsmCounters | null; nums: Record<string, number> | null; before: Record<string, number> | null; engine: LsmConfig["engine"] }) {
  const t = (id: string, label: string, hint: string, format: (v: number) => string) => <Tile key={id} label={label} hint={hint} value={nums ? format(nums[id]) : "…"} now={nums?.[id]} before={nums ? before?.[id] : undefined} format={format} />;
  const times = (v: number) => `${x2(v)}×`;
  return (
    <div className="grid gap-2">
    <dl data-lab-tiles className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2">
      {t("wa", "Write amplification", "Bytes written to disk for each byte the app wrote.", times)}
      {t("ra", "Disk reads per get", "Blocks read from disk, on average.", x2)}
      {t("aa", "Reads for a missing key", "What checking a key that is not there costs.", x2)}
      {t("sa", "Space used", "Disk taken for each byte of live data.", times)}
    </dl>
    {engine === "lsm" && (
      <details className="group">
        <summary className="t-caption flex min-h-11 cursor-pointer list-none items-center gap-1 text-ink">More numbers <span aria-hidden className="transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none">⌄</span></summary>
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2">
      {engine === "lsm" && t("runs", "SSTables now", "Places a get may have to look.", (v) => nf.format(v))}
      {engine === "lsm" && t("debt", "Compaction waiting", "Merges due but not yet done.", bytes)}
      {engine === "lsm" && t("fp", "False maybes", !k || k.bloomChecks ? "Filters that said maybe for a key not there." : "No filters, so every SSTable in range is read.", (v) => (k?.bloomChecks ? `${(v * 100).toFixed(1)}%` : "none"))}
      {engine === "lsm" && t("mem", "Filter memory", "RAM the bloom filters take.", bytes)}
        </dl>
      </details>
    )}
    </div>
  );
}
