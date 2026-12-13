"use client";
// "How the run works" (GH-122): a button for the run bar and the dialog it opens. The words about Run
// for real describe src/labs/design/run.ts; RunNotes.test.tsx fails if that file takes on an engine
// this text doesn't name.
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SIM_LIMITS } from "@/src/contracts/sim";
import type { ComponentType } from "@/src/contracts/components";
import { DESIGN_REQUESTS, QUEUE_SECONDS } from "@/src/labs/design/run";
import { useReducedMotion } from "@/src/scenario/useReducedMotion";
import { LIMIT_S, LOOP_S, PLACES, sceneAt, STILL_S } from "./runScene";

const LINK = "text-accent underline underline-offset-2 hover:text-accent-hover";
const BTN = "min-h-11 shrink-0 rounded-lg border border-grid-major bg-paper px-3 text-sm font-medium transition-colors duration-150 hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none";

export function HowRunWorksButton() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) dialog.current?.showModal?.();
    else dialog.current?.close?.();
  }, [open]);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="How the run works" title="How the run works" className={`${BTN} min-w-11 text-muted hover:text-ink max-sm:-ms-1.5`}>
        <span aria-hidden>?</span>
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-label="How the run works"
        className="m-auto max-h-[calc(100dvh-1.5rem)] w-[min(46rem,calc(100vw-1.5rem))] overflow-y-auto overflow-x-hidden overscroll-contain rounded-[12px] bg-paper p-0 text-start backdrop:bg-ink/40"
      >
        {open && <HowRunWorks onClose={() => setOpen(false)} />}
      </dialog>
    </>
  );
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="grid gap-2 border-t border-grid-major pt-4">
    <h3 className="t-title">{title}</h3>
    {children}
  </section>
);

export function HowRunWorks({ onClose }: { onClose?: () => void }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 p-5 sm:p-6" data-how-run-works>
      <header className="flex items-start justify-between gap-4">
        <div className="grid gap-1">
          <h2 className="t-h3">How the run works</h2>
          <p className="t-ui text-muted">Run is a simulation, worked out in your browser tab. It rents no servers and calls no cloud.</p>
        </div>
        {onClose && <button type="button" onClick={onClose} className={BTN}>Close</button>}
      </header>
      <RunDiagram />
      <Part title="Two kinds of number">
        <dl className="t-ui grid gap-2">
          <div><dt className="font-medium">The busy % on each box, as you draw</dt><dd>A quick estimate from formulas, for a load that holds steady. It updates with every change. Practice boards show it after your first run.</dd></div>
          <div><dt className="font-medium">The results, when you press Run</dt><dd>Requests are followed one by one, so bursts, failures and lines that keep growing all show.</dd></div>
        </dl>
      </Part>
      <Part title="Which run each result comes from">
        <dl className="t-ui grid gap-2">
          <div><dt className="font-medium">Practice boards and Build</dt><dd>One run of about 5,000 requests for each test case, at typical speeds and prices. Every figure and every check comes from it.</dd></div>
          <div><dt className="font-medium">Capstones and Interview</dt><dd>Each check, and the figure beside it, comes from one longer run of up to {SIM_LIMITS.server.maxRequests.toLocaleString("en-GB")} requests, at typical speeds and prices. The monthly bill and the spread are the middle of 20 shorter runs that vary both. Those often come out higher, so a p99 in the spread can be over the limit when its check has passed.</dd></div>
        </dl>
      </Part>
      <Part title="What Run for real runs, and where"><RealEngines /></Part>
      <Part title="What is modelled, not real">
        <p className="t-ui">The network, the servers and every cloud service. Their times and prices are worked out from published figures, so trust which design is better more than any single number. <Link href="/accuracy" className={LINK}>How accurate is this?</Link></p>
      </Part>
    </div>
  );
}

type Engine = { box: string; types: ComponentType[]; how: "Real code runs" | "Limit applied" | "Counted, not run"; what: string };
// Every kind of box but the client, as src/labs/design/run.ts treats it.
export const ENGINES: Engine[] = [
  { box: "Caches", types: ["cache"], how: "Real code runs", what: "Our own cache code, which stores and evicts keys for real, dropping the one unused for longest. Not a Redis server. Where a problem gives only a hit rate, the keys are picked to give that rate." },
  { box: "Queues", types: ["queue"], how: "Real code runs", what: `Our own message log, over ${QUEUE_SECONDS} simulated seconds. As in Kafka, one box reads each partition, at the speed your workers and the boxes behind them can manage. Not a Kafka server. In heavy traffic one message in the log stands for several.` },
  { box: "Rate limiters", types: ["rate_limiter"], how: "Limit applied", what: "Requests over the limit are turned away and go no further, by the same rule as the simulator." },
  { box: "App servers, workers, load balancers and API gateways", types: ["app_server", "worker", "load_balancer", "api_gateway"], how: "Counted, not run", what: "None of your code runs. The run shares requests out in turn between instances, or between the boxes behind a balancer, and counts them." },
  { box: "Databases, search, file stores and AI models", types: ["database", "search_index", "object_store", "llm_call"], how: "Counted, not run", what: "There is no database, search engine or model here: the run counts the requests that reach them and compares that with what the simulator says they can take." },
  { box: "CDNs", types: ["cdn"], how: "Counted, not run", what: "The hit rate is the simulator's." },
];

// Also shown inside the Run for real dialog (src/practice/lab/DesignRun.tsx).
export function RealEngines() {
  return (
    <div className="t-ui grid gap-3">
      <p>It sends {DESIGN_REQUESTS.toLocaleString("en-GB")} requests through your drawing in a background thread of this browser tab, in memory. Nothing runs on a server, and nothing is kept when you close it.</p>
      <dl className="grid gap-2">
        {ENGINES.map((e) => (
          <div key={e.box} className="grid gap-x-4 gap-y-0.5 border-t border-grid-fine pt-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <dt className="font-medium">{e.box}<span className={`t-caption block ${e.how === "Counted, not run" ? "" : "!text-good"}`}>{e.how}</span></dt>
            <dd>{e.what}</dd>
          </div>
        ))}
      </dl>
      <p>The latency still comes from the simulator, run again with the hit rates your caches really got.</p>
      <p className="t-caption">A real Postgres does run in the <Link href="/labs" className={LINK}>index lab</Link>: PGlite, which is Postgres compiled to WebAssembly, in your tab, with one connection, in memory. Run for real doesn&apos;t use it.</p>
    </div>
  );
}

const STEPS = [
  "Requests arrive at random moments, at the rate the problem sets.",
  "If every place in the box is taken, they wait in line.",
  "A box works on several at once. Each one's time is drawn at random around the typical time: most are quicker, a few take several times longer.",
  "Each request's time is its wait plus its work. The few slow ones are what make p99 long. A p99 check passes when 99 in 100 are under the limit.",
];
const ROAD = [52, 190] as const;
const GAP = 15;
const BOX_X = 222;
const Y = 62;
const BASE = 150; // the foot of the bars
const TALL = 17; // pixels for a second
const slotY = (slot: number) => Y + (slot - (PLACES - 1) / 2) * 26;

export function RunDiagram() {
  const reduced = useReducedMotion();
  const [t, setT] = useState(STILL_S);
  const [playing, setPlaying] = useState(true);
  const moving = playing && !reduced;
  useEffect(() => {
    if (!moving) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      setT((x) => (x + dt) % LOOP_S);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [moving]);
  // Standing still, the picture shows the line at its longest beside every request's time.
  const { dots } = sceneAt(reduced ? STILL_S : t);
  const { done } = sceneAt(reduced ? LOOP_S : t);
  const x = (d: (typeof dots)[number]) => {
    const spot = ROAD[1] - d.place * GAP;
    return d.at === "box" ? BOX_X : d.at === "line" ? spot : ROAD[0] + (spot - ROAD[0]) * d.along;
  };
  const num = (n: number, cx: number, cy: number) => (
    <g aria-hidden><circle cx={cx} cy={cy} r="8" fill="var(--ink)" /><text x={cx} y={cy + 3.5} textAnchor="middle" fontSize="10" fontWeight="600" fill="var(--paper)">{n}</text></g>
  );
  return (
    <figure className="m-0 grid gap-3">
      <div className="relative rounded-[10px] border border-grid-major bg-white">
        <svg viewBox="0 0 360 170" className="block h-auto w-full" role="img" aria-label="Requests travel from users to a box that works on two at once. Most are quick and a few are slow. When both places are taken a line forms, and some requests end up over the limit.">
          <line x1={ROAD[0] - 4} y1={Y} x2={BOX_X - 22} y2={Y} stroke="var(--grid-major)" strokeWidth="1.5" />
          <rect x="8" y={Y - 20} width="40" height="40" rx="5" fill="var(--paper)" stroke="var(--ink)" strokeWidth="1.5" />
          <text x="28" y={Y + 4} textAnchor="middle" fontSize="11" fill="var(--ink)">Users</text>
          <rect x={BOX_X - 22} y={Y - 28} width="44" height="56" rx="5" fill="var(--paper)" stroke="var(--accent)" strokeWidth="1.5" />
          <text x={BOX_X} y={Y + 42} textAnchor="middle" fontSize="11" fill="var(--ink)">2 at once</text>
          {num(1, 70, Y - 30)}
          {num(2, 160, Y - 30)}
          {num(3, BOX_X, Y - 42)}
          {num(4, 306, Y - 42)}
          {Array.from({ length: PLACES }, (_, i) => <circle key={i} cx={BOX_X} cy={slotY(i)} r="10" fill="none" stroke="var(--grid-major)" strokeWidth="1.5" />)}
          {dots.map((d) => (
            <g key={d.id} data-dot={d.at}>
              {d.at === "box" && <circle cx={BOX_X} cy={slotY(d.slot)} r="10" fill="none" stroke="var(--accent)" strokeWidth="3" pathLength="1" strokeDasharray={`${d.along} 1`} transform={`rotate(-90 ${BOX_X} ${slotY(d.slot)})`} />}
              <circle cx={x(d)} cy={d.at === "box" ? slotY(d.slot) : Y} r="5.5" fill={d.at === "line" ? "var(--gold-fill)" : "var(--accent)"} />
            </g>
          ))}
          <text x="306" y={BASE + 14} textAnchor="middle" fontSize="11" fill="var(--ink)">Time of each</text>
          <line x1="258" y1={BASE} x2="354" y2={BASE} stroke="var(--ink)" strokeWidth="1" />
          {done.map((r) => <rect key={r.id} data-late={r.late} x={260 + r.id * 9.4} y={BASE - r.took * TALL} width="7" height={r.took * TALL} rx="1.5" fill={r.late ? "var(--bad)" : "var(--good)"} />)}
          <line x1="258" y1={BASE - LIMIT_S * TALL} x2="354" y2={BASE - LIMIT_S * TALL} stroke="var(--bad)" strokeWidth="1" strokeDasharray="4 3" />
          <text x="354" y={BASE - LIMIT_S * TALL - 4} textAnchor="end" fontSize="10" fill="var(--bad)">limit</text>
        </svg>
        {!reduced && <button type="button" onClick={() => setPlaying((p) => !p)} className={`${BTN} absolute bottom-2 start-2`}>{playing ? "Pause" : "Play"}</button>}
      </div>
      <ol className="t-ui grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {STEPS.map((s, i) => <li key={s} className="flex gap-2"><span className="num font-semibold">{i + 1}</span><span>{s}</span></li>)}
      </ol>
    </figure>
  );
}
