"use client";
// The queue lab panel: a small partitioned log and its consumer group. One plain question, a guess,
// then the run plays back: partitions as logs with each consumer's committed offset and the waiting
// messages in red. Kill or add a consumer, send a poison message or skew the keys while it plays.
// The answer comes in words, then in charts. Every number is a seeded count.
import { line, scaleLinear } from "d3";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  assign,
  FREE_SCENE,
  QUEUE_CHALLENGES,
  QUEUE_LIMITS,
  RUN_SECONDS,
  type QueueEvent,
  type QueueResult,
  type QueueSample,
  type QueueScene,
  type QueueSettings,
} from "@/src/labs/queue";
import { useReducedMotion } from "@/src/scenario/useReducedMotion";
import Counter from "@/src/ui/bits/Counter";
import ElasticSlider from "@/src/ui/bits/ElasticSlider";
import { Choice } from "./controls";
import { Question } from "./Question";
import { useQueueRun } from "./useQueueRun";

const SPEED = 4; // simulated seconds per real second
const EXTRA_SECONDS = 30; // how far a late action runs on past itself
const SOLVED = "labs:solved"; // shared with the other labs' challenges
const nf = new Intl.NumberFormat("en-GB");
const secs = (t: number) => `${t.toFixed(1)} s`;
const delay = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
const LINE = ["#004add", "#b7791f", "#15803d", "#7c3aed", "#0e7490", "#be185d", "#475569", "#c2410c", "#4d7c0f", "#1d4ed8", "#86198f", "#334155"];

type Action = { kind: "kill" | "add" } | { kind: "poison"; partition: number } | { kind: "hot" | "dlq"; on: boolean };

const noSubscribe = () => () => {};
function idsOf(stored: string): string[] {
  try {
    const v: unknown = JSON.parse(stored);
    return Array.isArray(v) ? (v as string[]) : [];
  } catch {
    return [];
  }
}

export type QueueLabProps = {
  scene?: QueueScene; // one fixed scene; without it the panel offers free play and the challenges
  onRun?: (result: QueueResult) => void; // each time a run reaches its end
  title?: string;
  onClose?: () => void;
};

export function QueueLab({ scene, onRun, title, onClose }: QueueLabProps) {
  const [tab, setTab] = useState(FREE_SCENE.id);
  const stored = useSyncExternalStore(noSubscribe, () => localStorage.getItem(SOLVED) ?? "[]", () => "[]");
  const [fresh, setFresh] = useState<string[]>([]);
  const solved = [...idsOf(stored), ...fresh];
  const mark = useCallback((id: string) => {
    try {
      const all = [...new Set([...idsOf(localStorage.getItem(SOLVED) ?? "[]"), id])];
      localStorage.setItem(SOLVED, JSON.stringify(all));
    } catch {}
    setFresh((s) => (s.includes(id) ? s : [...s, id]));
  }, []);
  const scenes: QueueScene[] = [FREE_SCENE, ...QUEUE_CHALLENGES];
  const current = scene ?? scenes.find((s) => s.id === tab) ?? FREE_SCENE;
  return (
    <section aria-label="Queue lab" data-lab="queue" className="@container min-w-0 rounded-[10px] border border-grid-major bg-paper">
      <header className="flex items-start justify-between gap-3 border-b border-grid-major px-4 py-3">
        <div>
          <h3 className="t-title text-ink">{title ?? scene?.title ?? "Run a queue"}</h3>
          <p className="t-caption">A small partitioned log with a consumer group, on your machine; not real Kafka.</p>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close the lab" className="-me-2 -mt-1 grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:text-ink">
            <span aria-hidden className="text-2xl leading-none">×</span>
          </button>
        )}
      </header>
      {!scene && (
        <div role="tablist" aria-label="Queue lab" className="flex gap-1 overflow-x-auto border-b border-grid-major px-2">
          {scenes.map((s) => (
            <button key={s.id} role="tab" type="button" aria-selected={current.id === s.id} onClick={() => setTab(s.id)} className={`-mb-px flex min-h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm font-medium transition-colors motion-reduce:transition-none ${current.id === s.id ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"}`}>
              {s.title}
              {solved.includes(s.id) && <span aria-label="solved" className="text-good">✓</span>}
            </button>
          ))}
        </div>
      )}
      <Panel key={current.id} scene={current} onRun={onRun} onSolved={mark} />
    </section>
  );
}

function Panel({ scene, onRun, onSolved }: { scene: QueueScene; onRun?: (r: QueueResult) => void; onSolved: (id: string) => void }) {
  const reduced = useReducedMotion();
  const free = scene.id === FREE_SCENE.id;
  const [settings, setSettings] = useState<QueueSettings>(scene.settings);
  const [events, setEvents] = useState<QueueEvent[]>(scene.events);
  const [guess, setGuess] = useState<string | null>(null);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [clock, setClock] = useState(0); // Infinity means "the end of the run"
  const { error, run, start } = useQueueRun();

  const lastAction = events.reduce((m, e) => Math.max(m, e.at), 0);
  const seconds = Math.min(QUEUE_LIMITS.seconds, Math.max(RUN_SECONDS, Math.ceil(lastAction) + (lastAction > RUN_SECONDS - EXTRA_SECONDS ? EXTRA_SECONDS : 0)));

  useEffect(() => {
    const id = setTimeout(() => start(settings, events, scene.seed, seconds), 60);
    return () => clearTimeout(id);
  }, [settings, events, scene.seed, seconds, start]);

  const result = run?.result ?? null;
  const horizon = result?.seconds ?? seconds;
  const current = run?.events === events && result?.settings === settings; // the run shown is of what is set now
  const t = Math.min(clock, seconds);
  const ended = started && current && t >= horizon;

  // Playback. With reduced motion there is none: Run and every action jump to the end of the run.
  const moving = playing && t < seconds;
  useEffect(() => {
    if (!moving) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const step = Math.max(0, Math.min(0.1, (now - last) / 1000)) * SPEED;
      last = now;
      setClock((v) => Math.min(seconds, v + step));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [moving, seconds]);
  const playFrom = (at: number) => {
    setClock(reduced ? Infinity : at);
    setPlaying(!reduced);
  };

  const reported = useRef<QueueResult | null>(null);
  useEffect(() => {
    if (!ended || !result || reported.current === result) return;
    reported.current = result;
    onRun?.(result);
    if (scene.solved?.(result)) onSolved(scene.id);
  }, [ended, result, onRun, onSolved, scene]);

  const sample = useMemo(() => {
    if (!result) return null;
    return result.samples[Math.min(result.samples.length - 1, Math.floor(t * 10 + 1e-6))];
  }, [result, t]);

  const restart = (next: QueueSettings) => {
    setSettings(next);
    setEvents(scene.events);
    playFrom(0);
  };
  const set = <K extends keyof QueueSettings>(k: K, v: QueueSettings[K]) => restart({ ...settings, [k]: v });

  const act = (a: Action) => {
    // Just after now, so nothing already seen changes. A crash lands late between two commits, where
    // there is usually work done and not yet committed.
    const at = a.kind === "kill" ? (Math.floor(t * 2) + 1) / 2 + 0.4 : Math.round(t * 10) / 10 + 0.01;
    if (at >= QUEUE_LIMITS.seconds) return;
    setEvents((e) => [...e, { ...a, at } as QueueEvent]);
    playFrom(t);
  };

  const go = () => {
    setStarted(true);
    playFrom(0);
  };
  const reset = () => {
    setSettings(scene.settings);
    setEvents(scene.events);
    setGuess(null);
    setStarted(false);
    setPlaying(false);
    setClock(0);
  };

  // A switch changed mid-run is an event at that moment.
  const flip = (k: "hot" | "dlq", on: boolean) => act({ kind: k, on });
  const wanted = (k: "hot" | "dlq") => events.reduce((v, e) => (e.kind === k ? e.on : v), settings[k]);
  const hot = wanted("hot");
  const dlqOn = wanted("dlq");
  const alive = sample?.consumers.filter((c) => c.alive).length ?? settings.consumers;
  const asked = !free || (settings === scene.settings && events === scene.events);

  return (
    <div className="grid gap-4 p-4">
      <p className="t-body max-w-[70ch] text-ink">{scene.brief}</p>

      <div className="grid gap-5 @3xl:grid-cols-[minmax(15rem,17rem)_minmax(0,1fr)]">
        {/* On a narrow panel the run comes first once it has started: the answer, not the settings. */}
        <div data-lab-controls className={`grid min-w-0 content-start gap-4 ${started ? "order-last border-t border-grid-fine pt-4 @3xl:order-none @3xl:border-t-0 @3xl:pt-0" : ""}`}>
          {!started ? (
            <Question
              question={scene.guess.question}
              guess={
                <div role="radiogroup" aria-label={scene.guess.question} className="flex flex-wrap gap-1.5">
                  {scene.guess.options.map((o) => (
                    <button key={o.value} type="button" role="radio" aria-checked={guess === o.value} onClick={() => setGuess(o.value)} className={`min-h-10 rounded-full border px-4 text-sm transition-colors duration-150 pointer-coarse:min-h-11 motion-reduce:transition-none ${guess === o.value ? "border-accent bg-accent font-medium text-white" : "border-grid-major text-ink hover:border-ink"}`}>
                      {o.label}
                    </button>
                  ))}
                </div>
              }
              run={guess ? "Run it" : "Run without guessing"}
              onRun={go}
            />
          ) : (
            <>
          {(free || scene.id === "queue-drain") && <Slider label="Consumers" value={settings.consumers} min={1} max={QUEUE_LIMITS.consumers} step={1} show={(v) => `${v}`} onChange={(v) => set("consumers", v)} />}
          {free && (
            <>
              <Slider label="Messages a second" value={settings.rate} min={20} max={600} step={10} show={(v) => nf.format(v)} onChange={(v) => set("rate", v)} />
              <Slider label="Time to process one" value={settings.processMs} min={2} max={40} step={1} show={(v) => `${v} ms`} onChange={(v) => set("processMs", v)} hint={`One consumer handles about ${nf.format(Math.round(1000 / settings.processMs))} a second.`} />
              <Slider label="Partitions" value={settings.partitions} min={1} max={QUEUE_LIMITS.partitions} step={1} show={(v) => `${v}`} onChange={(v) => set("partitions", v)} />
              <Choice label="Assignment" value={settings.assignor} onChange={(v) => set("assignor", v)} options={[{ value: "range", label: "Range" }, { value: "roundrobin", label: "Round robin" }]} hint={settings.assignor === "range" ? "Each consumer gets a run of neighbouring partitions." : "Partitions are dealt out one at a time."} />
            </>
          )}
          {(free || scene.id === "queue-hotkey") && <Choice label="Keys" value={hot ? "hot" : "even"} onChange={(v) => v !== (hot ? "hot" : "even") && flip("hot", v === "hot")} options={[{ value: "even", label: "Spread out" }, { value: "hot", label: "One hot key" }]} hint={hot ? "7 messages in 10 share one key." : "Messages spread over 1,000 keys."} />}
          {(free || scene.id === "queue-poison") && <Choice label="Dead-letter queue" value={dlqOn ? "on" : "off"} onChange={(v) => v !== (dlqOn ? "on" : "off") && flip("dlq", v === "on")} options={[{ value: "off", label: "Off" }, { value: "on", label: "On" }]} hint={dlqOn ? "After 3 failed tries a message is set aside." : "A failing message is retried for ever."} />}
          <dl className="t-caption grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-grid-fine pt-3">
            <dt>Producers</dt>
            <dd className="text-ink">{nf.format(settings.rate)} a second{settings.backlog ? `, ${nf.format(settings.backlog)} already waiting` : ""}</dd>
            <dt>Consumers</dt>
            <dd className="text-ink">{settings.consumers} to start, {settings.processMs} ms a message</dd>
            <dt>Commits</dt>
            <dd className="text-ink">Every half second, after the work (at least once)</dd>
          </dl>
          <button type="button" onClick={reset} className={ACTION}>Start again</button>
            </>
          )}
        </div>

        <div data-lab-stage className="grid min-w-0 content-start gap-4" aria-busy={!current}>
          {error ? (
            <p role="alert" className="t-ui rounded-lg border border-bad/30 p-3 text-bad">{error}</p>
          ) : !started || !sample || !result ? (
            <IdleStage settings={scene.settings} note={started ? "Setting up the log…" : "Guess, then press Run: the partitions fill as it plays, and the answer comes here in words."} />
          ) : (
            <>
              <div aria-live="polite">
                {ended && <Answer scene={scene} result={result} verdict={asked && guess ? guess === scene.guess.right : null} />}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => act({ kind: "kill" })} className={ACTION}>Kill a consumer</button>
                <button type="button" disabled={alive >= QUEUE_LIMITS.consumers} onClick={() => act({ kind: "add" })} className={ACTION}>Add a consumer</button>
                <button type="button" onClick={() => act({ kind: "poison", partition: 1 })} className={ACTION}>Inject a poison message</button>
                <button type="button" aria-pressed={hot} onClick={() => flip("hot", !hot)} className={`${ACTION} aria-pressed:border-accent aria-pressed:text-accent`}>Skew the keys</button>
              </div>
              <Stage sample={sample} scale={result.samples[result.samples.length - 1].ends} />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <button type="button" disabled={reduced} onClick={() => (t >= seconds ? go() : setPlaying((p) => !p))} className={`${ACTION} min-w-24`}>{moving ? "Pause" : t >= seconds ? "Replay" : "Play"}</button>
                <div className="min-w-40 flex-1">
                  <ElasticSlider startingValue={0} maxValue={horizon} isStepped stepSize={1} value={Math.floor(t)} onChange={(v) => { if (v !== Math.floor(t)) { setPlaying(false); setClock(v); } }} valuePosition="none" ariaLabel="Time in the run" formatValue={(v) => `${v} seconds`} rangeColor="var(--ink)" thumb style={{ width: "100%" }} />
                </div>
                <span className="t-caption num w-24 text-end">{secs(t)} of {horizon} s</span>
              </div>
              <Counts sample={sample} />
              <Charts result={result} t={t} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

const ACTION = "min-h-10 rounded-lg border border-grid-major bg-paper px-3 text-sm font-medium text-ink transition-[border-color,transform] duration-150 enabled:hover:border-ink enabled:active:scale-[0.97] disabled:text-faint pointer-coarse:min-h-11 motion-reduce:transition-none";

function Slider({ label, value, min, max, step, show, onChange, hint }: { label: string; value: number; min: number; max: number; step: number; show: (v: number) => string; onChange: (v: number) => void; hint?: ReactNode }) {
  return (
    <div className="grid gap-1">
      <p className="t-label flex justify-between text-ink">
        <span aria-hidden>{label}</span>
        <span className="num">{show(value)}</span>
      </p>
      <ElasticSlider startingValue={min} maxValue={max} isStepped stepSize={step} value={value} onChange={(v) => v !== value && onChange(v)} valuePosition="none" ariaLabel={label} formatValue={show} rangeColor="var(--ink)" thumb style={{ width: "100%" }} />
      {hint && <p className="t-caption">{hint}</p>}
    </div>
  );
}

export function answerOf(scene: QueueScene, r: QueueResult): string[] {
  const last = r.samples[r.samples.length - 1];
  const out: string[] = [];
  const solved = scene.solved?.(r);
  if (solved) out.push(solved);
  else if (r.totalLag <= r.settings.rate) out.push(`The group kept up: ${nf.format(r.totalLag)} messages waiting after ${r.seconds} s, and 99 in 100 were processed within ${delay(r.p99)}.`);
  else {
    const worst = r.lag.indexOf(Math.max(...r.lag));
    const share = r.lag[worst] / r.totalLag;
    out.push(`The group fell behind: ${nf.format(r.totalLag)} messages waiting after ${r.seconds} s${share > 0.6 ? `, ${nf.format(r.lag[worst])} of them in partition ${worst}` : ""}.`);
  }
  last.stuck.forEach((s, p) => s && out.push(`Partition ${p} is stuck: the same message fails again and again, and everything behind it waits.`));
  if (!solved && r.dlq) out.push(`${r.dlq} ${r.dlq === 1 ? "message is" : "messages are"} in the dead-letter queue.`);
  if (r.rebalances) out.push(`${r.rebalances} ${r.rebalances === 1 ? "rebalance" : "rebalances"} stopped the group for ${(r.pausedMs / 1000).toFixed(1)} s in all.`);
  if (r.duplicates) out.push(`${nf.format(r.duplicates)} ${r.duplicates === 1 ? "message was" : "messages were"} processed twice: done but not yet committed when a consumer died.`);
  if (!solved && r.idle) out.push(`${r.idle} ${r.idle === 1 ? "consumer has" : "consumers have"} no partition and sit idle.`);
  return out;
}

function Answer({ scene, result, verdict }: { scene: QueueScene; result: QueueResult; verdict: boolean | null }) {
  const solved = !!scene.solved?.(result);
  return (
    <div data-answer className={`t-ui max-w-[75ch] rounded-lg border p-3 text-ink transition-opacity duration-300 starting:opacity-0 motion-reduce:transition-none ${solved ? "border-good/30 bg-[var(--good-bg)]" : "border-grid-major bg-[#f7f9fc]"}`}>
      {verdict !== null && <span className={`me-1.5 font-semibold ${verdict ? "text-good" : "text-bad"}`}>{verdict ? "You guessed right." : `Not quite: ${scene.guess.options.find((o) => o.value === scene.guess.right)!.label.toLowerCase()}.`}</span>}
      {solved && <span className="me-1.5 font-semibold text-good">Solved.</span>}
      {answerOf(scene, result).join(" ")}
    </div>
  );
}

// Before the run: the same stage at second zero, built from the scene's settings alone: the producer,
// each partition as an empty log (or its starting backlog) and the consumer the assignor gives it.
export function idleSample(st: QueueSettings): QueueSample {
  const ids = Array.from({ length: st.consumers }, (_, i) => i);
  const ends = Array.from({ length: st.partitions }, (_, p) => Math.floor(st.backlog / st.partitions) + (p < st.backlog % st.partitions ? 1 : 0));
  return { t: 0, ends, committed: ends.map(() => 0), lag: ends, waiting: st.backlog, owner: assign(st.partitions, ids, st.assignor), stuck: ends.map(() => false), consumers: ids.map((id) => ({ id, alive: true })), rebalancing: false, throughput: 0, p50: 0, p99: 0, duplicates: 0, dlq: 0, hot: st.hot, dlqOn: st.dlq };
}

function IdleStage({ settings, note }: { settings: QueueSettings; note: string }) {
  const s = idleSample(settings);
  return (
    <div className="grid gap-3" data-idle-stage>
      <p className="t-ui text-muted">{note}</p>
      <p className="t-caption flex flex-wrap items-center gap-2 text-ink">
        <span className="rounded-[5px] border border-ink px-2 py-0.5 font-semibold">Producer</span>
        <span aria-hidden>→</span>
        <span className="num">{nf.format(settings.rate)} messages a second, spread by key over {settings.partitions} partitions</span>
      </p>
      <Stage sample={s} scale={s.ends.map((e) => Math.max(e, 1))} />
    </div>
  );
}

// Every partition on one offset scale, set by the longest log of the whole run, so the logs grow
// as the run plays: grey is committed, red is waiting.
function Stage({ sample: s, scale }: { sample: QueueSample; scale: number[] }) {
  const x = scaleLinear([0, Math.max(1, ...scale)], [0, 100]);
  const idle = s.consumers.filter((c) => c.alive && !s.owner.includes(c.id));
  return (
    <figure className="m-0 grid gap-2">
      <figcaption className="t-label flex flex-wrap items-baseline justify-between gap-x-3 text-ink">
        <span>Partitions</span>
        <span className="t-caption">
          <span className="me-1 inline-block size-2.5 rounded-[2px] bg-grid-major align-middle" />committed
          <span className="ms-3 me-1 inline-block size-2.5 rounded-[2px] bg-bad/70 align-middle" />waiting
        </span>
      </figcaption>
      <div className={`grid gap-2 rounded-lg border border-grid-fine bg-[#f7f9fc] p-2.5 ${s.rebalancing ? "outline-2 outline-gold" : ""}`}>
        {s.rebalancing && <p className="t-caption font-semibold text-ink">Rebalancing: every consumer is paused.</p>}
        <ul className="grid gap-2">
          {s.lag.map((lag, p) => {
            const c = s.consumers.find((k) => k.id === s.owner[p]);
            const at = x(s.committed[p]);
            return (
              <li key={p} data-partition={p} data-stuck={s.stuck[p] || undefined} className="grid grid-cols-[1.75rem_minmax(0,1fr)] items-center gap-x-2">
                <span className="t-caption num row-span-2 text-ink">P{p}</span>
                <div className="relative h-6" aria-hidden>
                  <div className="absolute inset-y-1 start-0 rounded-[3px] bg-grid-major" style={{ width: `${at}%` }} />
                  <div data-lag-bar className="absolute inset-y-1 rounded-e-[3px] bg-bad/70" style={{ insetInlineStart: `${at}%`, width: `${x(s.ends[p]) - at}%` }} />
                  {c && (
                    <span className={`num absolute top-0 grid h-6 min-w-7 -translate-x-1/2 place-items-center rounded-[5px] border px-1 text-[11px] font-semibold ${c.alive ? "border-paper bg-ink text-paper" : "border-dashed border-bad bg-paper text-bad"}`} style={{ left: `clamp(14px, ${at}%, calc(100% - 14px))` }}>
                      {s.stuck[p] ? "✕ " : ""}C{c.id}
                    </span>
                  )}
                </div>
                <p className="t-caption num flex flex-wrap gap-x-3">
                  <span>offset {nf.format(s.committed[p])} of {nf.format(s.ends[p])}</span>
                  <span className={lag > 200 ? "font-semibold text-bad" : ""}>{nf.format(lag)} waiting</span>
                  <span>{!c ? "no consumer" : !c.alive ? `C${c.id} is down` : s.stuck[p] ? "stuck on a failing message" : `read by C${c.id}`}</span>
                </p>
              </li>
            );
          })}
        </ul>
        {idle.length > 0 && <p className="t-caption">Idle, with no partition: {idle.map((c) => `C${c.id}`).join(", ")}.</p>}
        {s.consumers.every((c) => !c.alive) && <p className="t-caption font-semibold text-bad">No consumer is left.</p>}
      </div>
    </figure>
  );
}

function Counts({ sample: s }: { sample: QueueSample }) {
  const waiting = s.lag.reduce((a, b) => a + b, 0);
  const tile = (label: string, value: number, hint: string, suffix = "", decimals = 0) => (
    <div key={label} className="rounded-lg border border-grid-fine px-3 py-2">
      <dt className="t-caption text-ink">{label}</dt>
      <dd className="m-0">
        <span className="num flex items-baseline gap-1 text-lg text-ink">
          <Counter value={value} decimals={decimals} locale="en-GB" fontSize={18} textColor="var(--ink)" tabular intro={false} motionBlur={false} duration={0.25} bounce={0} />
          {suffix}
        </span>
        <span className="t-caption block">{hint}</span>
      </dd>
    </div>
  );
  return (
    <dl data-lab-tiles className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2">
      {tile("Waiting", waiting, "Messages not yet committed.")}
      {tile("Processed now", s.throughput, "In the last second.", "/s")}
      {s.p99 >= 1000 ? tile("Delay, p99", Math.round(s.p99 / 100) / 10, "Send to processed, last 2 s.", "s", 1) : tile("Delay, p99", Math.round(s.p99), "Send to processed, last 2 s.", "ms")}
      {tile("Processed twice", s.duplicates, "Redelivered after a crash.")}
      {tile("Dead letters", s.dlq, "Set aside after 3 tries.")}
    </dl>
  );
}

function Charts({ result, t }: { result: QueueResult; t: number }) {
  const { samples, seconds, settings } = result;
  const shown = samples.slice(0, Math.floor(t * 10 + 1e-6) + 1);
  const P = settings.partitions;
  // Scales are fixed by the whole run, so an axis never moves under the line as it draws.
  const top = (f: (s: QueueSample) => number) => Math.max(1, ...samples.map(f));
  return (
    <div className="grid gap-4 @2xl:grid-cols-2">
      <div className="@2xl:col-span-2">
        <Chart
          title="Messages waiting, by partition"
          unit="messages"
          seconds={seconds}
          max={top((s) => Math.max(...s.lag))}
          series={Array.from({ length: P }, (_, p) => ({ name: `P${p}`, color: LINE[p], points: shown.map((s) => [s.t, s.lag[p]] as const) }))}
        />
      </div>
      <Chart
        title="Delay from send to processed"
        unit="ms"
        seconds={seconds}
        max={top((s) => s.p99)}
        series={[
          { name: "p50", color: LINE[0], points: shown.map((s) => [s.t, s.p50] as const) },
          { name: "p99", color: LINE[1], points: shown.map((s) => [s.t, s.p99] as const) },
        ]}
      />
      <Chart
        title="Messages processed a second"
        unit="a second"
        seconds={seconds}
        max={Math.max(settings.rate, top((s) => s.throughput))}
        target={{ value: settings.rate, name: "produced" }}
        series={[{ name: "processed", color: LINE[2], points: shown.map((s) => [s.t, s.throughput] as const) }]}
      />
    </div>
  );
}

type Series = { name: string; color: string; points: (readonly [number, number])[] };

// The plot stretches to its box; the tick labels are HTML, so they never stretch with it.
function Chart({ title, unit, seconds, max, series, target }: { title: string; unit: string; seconds: number; max: number; series: Series[]; target?: { value: number; name: string } }) {
  const W = 600;
  const H = 120;
  const x = scaleLinear([0, seconds], [0, W]);
  const y = scaleLinear([0, max], [H, 0]).nice(3);
  const path = line<readonly [number, number]>((d) => x(d[0]), (d) => y(d[1]));
  const yTicks = y.ticks(3);
  return (
    <figure className="m-0 grid gap-1">
      <figcaption className="grid gap-0.5">
        <span className="t-label text-ink">{title}</span>
        <span className="t-caption flex flex-wrap gap-x-3">
          <span>{unit}</span>
          {series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1">
              <span aria-hidden className="inline-block h-0.5 w-3.5" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
          {target && <span className="inline-flex items-center gap-1"><span aria-hidden className="inline-block w-3.5 border-t-2 border-dashed border-ink" />{target.name}</span>}
        </span>
      </figcaption>
      <div className="relative mt-1.5 ps-12">
        {yTicks.map((v) => (
          <span key={v} aria-hidden className="t-caption num absolute start-0 w-10 -translate-y-1/2 text-end text-[11px]" style={{ top: `${(y(v) / H) * 100}%` }}>{nf.format(v)}</span>
        ))}
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-28 w-full overflow-visible" role="img" aria-label={`${title}, in ${unit}, over ${seconds} seconds`}>
          {yTicks.map((v) => <line key={v} x1={0} x2={W} y1={y(v)} y2={y(v)} className="stroke-grid-major" strokeWidth={1} vectorEffect="non-scaling-stroke" />)}
          {target && <line x1={0} x2={W} y1={y(target.value)} y2={y(target.value)} className="stroke-ink" strokeWidth={1.5} strokeDasharray="6 5" vectorEffect="non-scaling-stroke" />}
          {series.map((s) => <path key={s.name} data-series={s.name} d={path(s.points) ?? ""} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
        </svg>
      </div>
      <div aria-hidden className="t-caption num flex justify-between ps-12 text-[11px]">
        {[0, 0.5, 1].map((r) => <span key={r}>{Math.round(seconds * r)}{r === 1 ? " s" : ""}</span>)}
      </div>
    </figure>
  );
}
