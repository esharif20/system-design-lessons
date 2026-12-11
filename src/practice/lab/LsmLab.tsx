"use client";
// The LSM lab panel (GH-88): a small, real log-structured engine replays a seeded workload. The run
// plays back as levels of SSTables that flush and merge, a compaction-debt line, and the counters.
// Every number is a seeded count, the same on every machine.
import { useEffect, useMemo, useRef, useState } from "react";
import type { LsmSettings } from "@/src/contracts";
import { DEFAULT_CONFIG, type LsmConfig, type LsmCounters, type LsmFrame, type LsmWorkload } from "@/src/labs/lsm";
import { toConfig } from "@/src/labs/lsmGrade";
import { useReducedMotion } from "@/src/scenario/useReducedMotion";
import { useLsmRun, type LsmRun } from "./useLsmRun";

const POINTS = 40;
const PLAY_MS = 1600;
const nf = new Intl.NumberFormat("en-GB");
const x2 = (v: number) => (v >= 10 ? v.toFixed(1) : v.toFixed(2));
const bytes = (b: number) => (b >= 1_048_576 ? `${(b / 1_048_576).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : `${b} B`);

export type LsmControl = "engine" | "compaction" | "memtableKeys" | "bitsPerKey" | "compactionRate" | "pageBytes";

// The choices each control offers. Our example values, not the book's.
const OPTIONS: Record<LsmControl, { label: string; values: (string | number | null)[]; show: (v: never) => string; help: string }> = {
  engine: { label: "Storage engine", values: ["lsm", "btree"], show: ((v: string) => (v === "lsm" ? "LSM-tree" : "B-tree")) as never, help: "An LSM-tree appends and merges; a B-tree overwrites pages in place." },
  compaction: { label: "Compaction", values: ["tiered", "levelled"], show: ((v: string) => (v === "tiered" ? "Size-tiered" : "Levelled")) as never, help: "Size-tiered merges similar-sized SSTables; levelled keeps one sorted run per level." },
  memtableKeys: { label: "Memtable size", values: [250, 500, 1000, 2000, 4000], show: ((v: number) => `${nf.format(v)} keys`) as never, help: "Entries held in memory before they are flushed to an SSTable." },
  bitsPerKey: { label: "Bloom filter", values: [0, 2, 4, 6, 8, 10, 12, 16, 20], show: ((v: number) => (v ? `${v} bits a key` : "None")) as never, help: "Memory per key in each SSTable's filter. More bits, fewer false maybes." },
  compactionRate: { label: "Compaction bandwidth", values: [1, 2, 3, 4, 6, 8, 12, 16, null], show: ((v: number | null) => (v === null ? "Unlimited" : `${v}× the write rate`)) as never, help: "Bytes compaction may write for each byte the application writes." },
  pageBytes: { label: "B-tree page size", values: [4096, 8192, 16384], show: ((v: number) => `${v / 1024} KB`) as never, help: "A B-tree rewrites one whole page for each update." },
};

export function LsmLab({ workload, start, controls, onRun, title = "Run it for real", onClose }: { workload: LsmWorkload; start: LsmSettings; controls: LsmControl[]; onRun?: (settings: LsmSettings, counters: LsmCounters) => void; title?: string; onClose?: () => void }) {
  const reduced = useReducedMotion();
  const [settings, setSettings] = useState<LsmSettings>(start);
  const config = useMemo(() => toConfig(settings), [settings]);
  const { state, run, start: go } = useLsmRun(POINTS);

  // Keyed on the workload's content, so a parent passing an equal new object does not rerun it.
  const workKey = JSON.stringify(workload);
  useEffect(() => {
    const t = setTimeout(() => go(config, JSON.parse(workKey) as LsmWorkload), 120);
    return () => clearTimeout(t);
  }, [config, workKey, go]);

  const last = useRef<LsmRun | null>(null);
  useEffect(() => {
    if (run && run !== last.current) {
      last.current = run;
      onRun?.(settings, run.result.counters);
    }
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps -- once per new run

  const frame = usePlayback(run, reduced);
  const shown = (c: LsmControl) => controls.includes(c) && !(config.engine === "btree" && ["compaction", "memtableKeys", "bitsPerKey", "compactionRate"].includes(c)) && !(config.engine === "lsm" && c === "pageBytes");

  return (
    <section aria-label="LSM lab" className="rounded-[10px] border border-grid-major bg-paper">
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
      <div className="grid gap-5 p-4 lg:grid-cols-[17rem_1fr]">
        <div className="grid content-start gap-4">
          {(Object.keys(OPTIONS) as LsmControl[]).filter(shown).map((c) => (
            <Control key={c} control={c} value={(settings[c] ?? (c === "compactionRate" ? null : (DEFAULT_CONFIG as never)[c])) as never} onChange={(v) => setSettings((s) => ({ ...s, [c]: v }))} />
          ))}
          <Workload w={workload} />
        </div>
        <div className="grid min-w-0 content-start gap-4" aria-busy={state.status === "running"}>
          {state.status === "dead" || state.status === "error" ? (
            <p role="alert" className="t-ui rounded-lg border border-bad/30 p-3 text-bad">{state.message}</p>
          ) : run?.config.engine === "btree" ? (
            <Btree run={run} />
          ) : (
            <>
              <Levels frame={run?.result.frames[Math.max(0, Math.min(POINTS, frame) - 1)] ?? null} />
              <Debt frames={run?.result.frames ?? []} upto={frame} />
            </>
          )}
          {run && frame >= POINTS && state.status !== "dead" && <Counters k={run.result.counters} engine={run.config.engine} />}
        </div>
      </div>
    </section>
  );
}

function Control({ control, value, onChange }: { control: LsmControl; value: string | number | null; onChange: (v: string | number | null) => void }) {
  const o = OPTIONS[control];
  const id = `lsm-${control}`;
  const few = o.values.length <= 3;
  return (
    <div>
      {few ? (
        <fieldset>
          <legend className="t-label mb-2 text-ink">{o.label}</legend>
          <div role="radiogroup" className="grid auto-cols-fr grid-flow-col rounded-lg border border-grid-major p-0.5">
            {o.values.map((v) => (
              <button key={String(v)} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={`min-h-11 rounded-md px-2 text-sm font-medium transition-colors duration-150 ${value === v ? "bg-ink text-paper" : "text-muted hover:text-ink"}`}>
                {o.show(v as never)}
              </button>
            ))}
          </div>
        </fieldset>
      ) : (
        <label htmlFor={id} className="t-label grid gap-1.5 text-ink">
          {o.label}
          <select id={id} value={String(value)} onChange={(e) => onChange(o.values.find((v) => String(v) === e.target.value) ?? null)} className="min-h-11 rounded-lg border border-grid-major bg-paper px-2 text-sm">
            {o.values.map((v) => <option key={String(v)} value={String(v)}>{o.show(v as never)}</option>)}
          </select>
        </label>
      )}
      <p className="t-caption mt-1.5">{o.help}</p>
    </div>
  );
}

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
      <dd className="text-ink">{nf.format(w.keyspace)}, {w.skew ? `Zipf skew ${w.skew}` : "all equally likely"}</dd>
    </dl>
  );
}

function usePlayback(run: LsmRun | null, reduced: boolean) {
  const [frame, setFrame] = useState(0);
  const raf = useRef(0);
  useEffect(() => {
    if (!run) return;
    if (reduced || run.config.engine === "btree") return setFrame(POINTS);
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

// One row per level, newest SSTables on the left. Widths grow with size (square root, so a big
// bottom level does not crowd out the small fresh flushes).
function Levels({ frame }: { frame: LsmFrame | null }) {
  const levels = useMemo(() => {
    const m = new Map<number, LsmFrame["runs"]>();
    for (const r of frame?.runs ?? []) m.set(r.level, [...(m.get(r.level) ?? []), r]);
    return [...m].sort((a, b) => a[0] - b[0]);
  }, [frame]);
  const unit = useMemo(() => Math.max(1, ...(frame?.runs ?? []).map((r) => Math.sqrt(r.bytes))), [frame]);
  return (
    <figure className="m-0">
      <figcaption className="t-label mb-2 flex justify-between text-ink">
        <span>SSTables by level, as it runs</span>
        <span className="t-caption tabular-nums">{frame ? `${nf.format(frame.op)} operations, ${frame.runs.length} SSTables` : "Running"}</span>
      </figcaption>
      <div className="grid min-h-40 content-start gap-1.5 rounded-lg border border-grid-fine bg-grid-fine/40 p-2">
        {levels.length === 0 && <p className="t-caption p-2">Nothing flushed yet: everything is still in the memtable.</p>}
        {levels.map(([level, runs]) => (
          <div key={level} className="grid grid-cols-[2.25rem_1fr] items-center gap-2">
            <span className="t-caption font-mono">L{level}</span>
            <div className="flex min-w-0 flex-wrap gap-1">
              {runs.map((r) => (
                <span
                  key={r.id}
                  title={`SSTable ${r.id}: ${bytes(r.bytes)}`}
                  className={`h-6 shrink-0 rounded-[3px] transition-[width,opacity] duration-300 ease-[var(--ease-out)] starting:opacity-0 motion-reduce:transition-none ${level === 0 ? "bg-accent/70" : "bg-accent"}`}
                  style={{ width: `calc(${Math.max(3, (Math.sqrt(r.bytes) / unit) * 100) * (level === 0 ? 0.45 : 1)}% - 4px)`, minWidth: 6 }}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </figure>
  );
}

// Compaction that is due but not done, over the run.
function Debt({ frames, upto }: { frames: LsmFrame[]; upto: number }) {
  const W = 600;
  const H = 90;
  const peak = Math.max(0, ...frames.map((f) => f.debtBytes));
  const max = Math.max(1, peak);
  const shown = frames.slice(0, upto);
  const d = shown.map((f, i) => `${i ? "L" : "M"}${((i / Math.max(1, POINTS - 1)) * W).toFixed(1)},${(H - 4 - (f.debtBytes / max) * (H - 8)).toFixed(1)}`).join("");
  const now = shown.at(-1)?.debtBytes ?? 0;
  return (
    <figure className="m-0">
      <figcaption className="t-label mb-2 flex justify-between text-ink">
        <span>Compaction still waiting</span>
        <span className="t-caption tabular-nums">{peak ? `${bytes(now)} now, peak ${bytes(peak)}` : "none: it kept up"}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-20 w-full" role="img" aria-label={`Compaction debt, ${bytes(now)} at the end`}>
        <line x1={0} x2={W} y1={H - 4} y2={H - 4} className="stroke-grid-major" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <path d={d} fill="none" className="stroke-gold" strokeWidth={2.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </figure>
  );
}

function Btree({ run }: { run: LsmRun }) {
  const k = run.result.counters;
  return (
    <div className="grid gap-2 rounded-lg border border-grid-fine p-3">
      <p className="t-label text-ink">B-tree, counted</p>
      <p className="t-ui text-ink">
        {k.btreeLevels} levels below a cached root. Every update wrote its log record and one {bytes(run.config.pageBytes)} page; {nf.format(k.splits)} pages split, each writing three pages.
      </p>
      <p className="t-caption">No compaction, so nothing to fall behind; the cost is paid on every write.</p>
    </div>
  );
}

function Counters({ k, engine }: { k: LsmCounters; engine: LsmConfig["engine"] }) {
  const rows: [string, string][] = [
    ["Write amplification", `${x2(k.writeAmp)}×`],
    ["Disk reads per get", x2(k.readAmp)],
    ["… for a key never written", x2(k.absentReadAmp)],
    ["Space on disk ÷ live data", `${x2(k.spaceAmp)}×`],
    ...(engine === "lsm"
      ? ([
          ["SSTables now", nf.format(k.runs)],
          ["Compaction waiting", bytes(k.debtBytes)],
          ["Bloom false maybes", k.bloomChecks ? `${(k.fpRate * 100).toFixed(1)}%` : "no filters"],
          ["Filter memory", bytes(k.bloomBytes)],
        ] as [string, string][])
      : []),
  ];
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {rows.map(([label, value]) => (
        <div key={label} className="rounded-lg border border-grid-fine px-3 py-2">
          <dt className="t-caption">{label}</dt>
          <dd className="font-mono text-lg tabular-nums text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
