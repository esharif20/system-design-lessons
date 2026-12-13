"use client";
// GH-93 build mode: the open-book half of a slice. The design doc is pinned beside the board, the
// checks are listed before the first run, every run is a version with the one before it drawn as a
// ghost, and "Run for real" puts the board through the real engines. No session, no AI, no clock.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { graphHash, type DesignGraph, type SimResult, type TestCase } from "@/src/contracts";
import { DesignRunButton } from "@/src/practice/lab/DesignRun";
import { CallIt } from "@/src/practice/calls/CallIt";
import { LeanBoard } from "@/src/practice/workspace/parts";
import { createScenarioApi } from "@/src/scenario/api";
import { BoardScreen } from "@/src/scenario/BoardScreen";
import { Bill, budgetOf } from "@/src/scenario/Bill";
import { ms } from "@/src/scenario/runs";
import { servedAnything } from "@/src/scenario/RunResults";
import { createSimClient, type SimClient } from "@/src/scenario/simClient";
import type { ScenarioView } from "@/src/scenario/view";
import type { BoardElement } from "@/src/scenario/board";
import { load, save } from "@/src/scenario/persist";
import type { BoardHandle } from "@/src/scenario/Whiteboard";
import { starter } from "@/src/tour/board";
import { boardIn, canRun, casesIn, chapterOf, paneAfterRun, eventFirst, showsReplay } from "@/src/tour/stages";
import { Guide } from "@/src/tour/Guide";
import { useTour } from "@/src/tour/useTour";
import { primary } from "@/src/ui/Button";
import { checkLine, type BuildDoc } from "./doc";
import { DesignDoc } from "./DesignDoc";
import { gbpMonth } from "./format";
import { ModeSwitch } from "./ModeSwitch";
import { WhatAboutB } from "./WhatAboutB";
import { Workings } from "@/src/workings/Workings";
import { addVersion, boardDiff, checkValue, makeVersion, type Version } from "./versions";

const EDGE = "px-[clamp(16px,2.5vw,40px)]";
// The column beside the board: the doc, or the call in its place. A whole pane on phones.
const SIDE = "min-h-0 w-full shrink-0 flex-col overflow-y-auto border-e border-grid-major bg-paper p-5 lg:w-[clamp(18.75rem,calc(100vw-45.5rem),24rem)] xl:w-[26rem]"; // between lg and xl it gives way, so the board keeps 600px (GH-117)
const noop = () => () => {};
const EMPTY: DesignGraph = { version: 1, nodes: [], edges: [] };
// The same request budget as interview mode's pass mark (src/progress/recordCapstone.ts).
const MAX_REQUESTS = 5000;
type PhoneTab = "doc" | "board" | "runs" | "call";
const TAB_LABEL: Record<PhoneTab, string> = { doc: "Doc", board: "Board", runs: "Runs", call: "Call" };

export function fmt(kind: string, v: number): string {
  if (!Number.isFinite(v)) return "–";
  if (kind === "p99_below" || kind === "queue_lag_below") return ms(v);
  if (kind === "error_rate_below") return `${+(v * 100).toFixed(2)}%`;
  if (kind === "monthly_cost_below") return gbpMonth(v);
  if (kind === "throughput_at_least") return `${Math.round(v).toLocaleString("en-GB")}/s`;
  return String(v);
}

// This run's numbers against each check, with the version before as a faint ghost beside them.
function Results({ doc, now, before }: { doc: BuildDoc; now: Version; before?: Version }) {
  return (
    <div data-results className="grid gap-4 @3xl:grid-cols-2">
      {doc.cases.map((tc, i) => {
        const c = now.cases[i];
        const g = before?.cases.find((x) => x.caseId === tc.id);
        return (
          <section key={tc.id} data-checks aria-label={tc.label}>
            <h3 className="t-label flex items-baseline justify-between gap-3">
              <span>{tc.label}</span>
              <span className={`shrink-0 font-semibold ${c.pass ? "text-good" : "text-bad"}`}>{c.pass ? "Held" : `${c.met} of ${c.total}`}</span>
            </h3>
            <table className="t-ui mt-1 w-full">
              <thead className="sr-only"><tr><th>Check</th><th>This run</th><th>Version before</th></tr></thead>
              <tbody>
                {tc.invariants.map((inv) => {
                  const pass = !c.failed.includes(inv.id);
                  return (
                    <tr key={inv.id} data-check={inv.kind} data-check-id={inv.id} className="border-t border-grid-fine">
                      <td className="py-1.5 pe-3"><span aria-hidden className={`me-2 inline-block size-2 rounded-full ${pass ? "bg-good" : "bg-bad"}`} /><span className="sr-only">{pass ? "Met: " : "Not met: "}</span>{checkLine(inv)}</td>
                      <td className="num py-1.5 text-end font-medium">{fmt(inv.kind, checkValue(inv, c))}</td>
                      <td className="num w-20 py-1.5 text-end text-faint">{g && before && !(inv.kind === "p99_below" && inv.op && !(inv.op in g.p99Ms)) ? fmt(inv.kind, checkValue(inv, g)) : ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        );
      })}
    </div>
  );
}

function Versions({ list }: { list: readonly Version[] }) {
  if (!list.length) return <p className="t-ui text-muted">No runs yet. Each run of a changed board becomes a version, listed here with what changed.</p>;
  return (
    <ol aria-label="Versions" className="grid">
      {[...list].reverse().map((v) => {
        const prev = list.find((x) => x.n === v.n - 1);
        const diff = prev ? boardDiff(prev.graph, v.graph) : [];
        return (
          <li key={v.n} className="grid gap-0.5 border-b border-grid-major py-2.5 last:border-b-0">
            <p className="flex items-baseline justify-between gap-3">
              <span className="t-ui font-medium">v<span className="num">{v.n}</span> <span className="t-caption num">{gbpMonth(v.costUsd)} a month</span></span>
              <span className={`t-ui shrink-0 font-semibold ${v.passed ? "text-good" : "text-bad"}`}>{v.passed ? "Held" : `${v.met} of ${v.total}`}</span>
            </p>
            {prev && <p className="t-caption">{diff.length ? diff.join(" · ") : "Arrows moved; same parts"}</p>}
          </li>
        );
      })}
    </ol>
  );
}

// LeanBoard fills a positioned parent; the board inside is a flex row.
function Lean({ on, children }: { on: boolean; children: ReactNode }) {
  if (!on) return children;
  return <LeanBoard><div className="flex size-full">{children}</div></LeanBoard>;
}

// `guided` (GH-108): the first run, with the tour over this same screen. Rendered in the browser only
// (GuidedBuild), because where the learner is comes from its storage.
export function BuildMode({ doc, scenario: given, interviewHref, guided = false }: { doc: BuildDoc; scenario: ScenarioView; interviewHref: string; guided?: boolean }) {
  // The tour draws on a board of its own, so it never touches one the learner already has. Once it
  // ends, an empty build board takes over what they drew.
  const [free] = useState(() => guided && load(window.localStorage, given.id).elements.length === 0);
  const guidedId = `${given.id}:guided`;
  const tour = useTour(guided, guidedId);
  // Each chapter of the tour runs its own boxes and requests; the last one is the whole problem (GH-117).
  const chapter = tour.on ? chapterOf(tour.stage) : 3;
  const cases = useMemo(() => casesIn(doc.cases, chapter), [doc.cases, chapter]);
  const scenario = useMemo(() => {
    const s = guided && (tour.on || !free) ? { ...given, id: guidedId } : given;
    return chapter === 3 ? s : { ...s, testCases: cases };
  }, [given, guided, guidedId, tour.on, free, chapter, cases]);
  const [board, setBoard] = useState<BoardHandle | null>(null);
  const [elements, setElements] = useState<readonly BoardElement[]>([]);
  const [sims, setSims] = useState<SimResult[]>([]); // the latest run in full
  const [ranCases, setRanCases] = useState<TestCase[]>([]); // and what it ran: the tour moves on to other cases
  const api = useMemo(() => createScenarioApi(), []);
  const [drawn, setDrawn] = useState<DesignGraph>(EMPTY);
  const graph = useMemo(() => boardIn(drawn, chapter), [drawn, chapter]);
  const labelOf = useRef<(id: string) => string>((id) => id);
  const [versions, setVersions] = useState<Version[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<PhoneTab>(guided ? "board" : "doc");
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  // The trimmed toolbar of the practice problems, where there is room for a toolbar. Read once, so a
  // resize never remounts the board.
  const [wide] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.("(min-width: 1024px)").matches);
  const [drawer, setDrawer] = useState<"b" | "call" | null>(null); // one at a time
  const bOpen = drawer === "b";
  const callOpen = drawer === "call";
  const [called, setCalled] = useState(false); // opened once, the call keeps its state while it is put away
  const [tray, setTray] = useState(true);
  const [refit, setRefit] = useState(0); // bumped when the board's room changes
  const [tourBoxes, setTourBoxes] = useState<readonly string[]>([]); // what the tour's step is about
  const showTray = (open: boolean) => { setTray(open); setRefit((n) => n + 1); };
  const [runs, setRuns] = useState(0); // each finished run folds the board's details panel
  const show = useRef<(nodeId: string) => void>(() => {});
  const onShowNode = useCallback((fn: (nodeId: string) => void) => { show.current = fn; }, []);
  const sim = useRef<SimClient | null>(null);
  useEffect(() => {
    sim.current = createSimClient(() => new Worker(new URL("../sim/worker.ts", import.meta.url), { type: "module" }));
    return () => sim.current?.dispose();
  }, []);

  const onGraph = useCallback((g: DesignGraph, label: (id: string) => string) => {
    setDrawn(g);
    labelOf.current = label;
  }, []);
  const port = useMemo(
    () => ({ api, sessionId: null, estimates: {}, submitted: false, ensureSession: () => Promise.reject(new Error("Build mode keeps no session")), onSubmitted: () => {}, onGraph, onShowNode, ...(guided && { starter: starter(given.references.at(-1)!.graph, wide), onBoard: setBoard, onElements: setElements }) }),
    [api, onGraph, onShowNode, guided, given, wide],
  );

  const endTour = () => {
    if (free) save(window.localStorage, given.id, { elements: elements.filter((e) => !e.isDeleted) });
    // Runs of one part of the design are no version of the whole.
    if (chapter < 3) {
      setVersions([]);
      setSims([]);
    }
    tour.end();
    setRefit((n) => n + 1); // the doc comes back beside the board
  };

  const runnable = graph.nodes.some((n) => n.type === "client") && graph.edges.length > 0;
  async function run() {
    if (!sim.current || !runnable) return;
    setBusy(true);
    setError(null);
    try {
      const results: SimResult[] = [];
      for (const tc of cases) results.push(await sim.current.run<SimResult>({ kind: "simulate", graph, testCase: tc, opts: { maxRequests: MAX_REQUESTS } }));
      setVersions((list) => addVersion(list, makeVersion(0, graph, cases, results)));
      setSims(results);
      setRanCases(cases);
      setTab(tour.on ? paneAfterRun(tour.stage) : "runs");
      showTray(true);
      setRuns((n) => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The run failed.");
    } finally {
      setBusy(false);
    }
  }

  // The newest version is the one on the board only if the board has not changed since.
  const latest = versions.at(-1);
  const before = latest ? versions.find((v) => v.n === latest.n - 1) : undefined;
  const stale = latest !== undefined && graph.nodes.length > 0 && makeHash(graph) !== latest.hash;

  const green = latest !== undefined && latest.passed && !stale;
  // GH-104: offered once a board holds, and kept after that, since a smallest fix is made on the board.
  const openCall = () => {
    setCalled(true);
    setDrawer("call");
    setTab("call");
    showTray(false); // the call is about the board, so the board gets the room
  };
  const closeCall = () => {
    setDrawer(null);
    if (tab === "call") setTab("runs");
  };
  const callButton = !tour.on && scenario.shift && (green || called) && !callOpen && (
    <button type="button" onClick={openCall} aria-expanded={false} aria-controls="call-it" className="min-h-11 shrink-0 rounded-lg border border-grid-major bg-paper px-4 text-sm font-semibold text-ink transition-colors hover:border-ink">Call it</button>
  );

  const runBar = (
    <div data-runbar className={`flex shrink-0 items-center justify-end gap-2 border-t border-grid-major bg-paper py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] max-sm:gap-1.5 max-sm:px-2 ${EDGE}`}>
      <p className={`t-caption me-auto min-w-0 ${error ? "" : "max-sm:sr-only"}`} aria-live="polite">
        {error ? <span className="text-bad">{error}</span>
          : !runnable ? "Connect the client to what it calls to start running."
          : latest ? <>v<span className="num">{latest.n}</span> {latest.passed ? "held every check" : `met ${latest.met} of ${latest.total} checks`}{stale ? ". The board has changed since." : "."}</>
          : <>Runs <span className="num">{doc.cases.length}</span> cases, <span className="num">{doc.checks.reduce((t, c) => t + c.checks.length, 0)}</span> checks.</>}
      </p>
      {!tour.on && scenario.pairs.length > 0 && (
        <button type="button" onClick={() => { closeCall(); setDrawer(bOpen ? null : "b"); }} aria-expanded={bOpen} aria-controls="what-about-b" disabled={!runnable} className="min-h-11 shrink-0 rounded-lg border border-grid-major bg-paper px-4 max-sm:px-2.5 text-sm font-semibold text-ink transition-colors hover:border-ink disabled:opacity-50">What about B?</button>
      )}
      {(!tour.on || showsReplay(tour.stage)) && <span data-real className="contents"><DesignRunButton graph={graph} testCases={tour.on ? eventFirst(doc.cases) : doc.cases} probes={scenario.probes} labelOf={(id) => labelOf.current(id)} disabled={busy || !runnable} /></span>}
      <button type="button" data-run onClick={run} disabled={busy || !runnable || (tour.on && !canRun(tour.stage))} aria-label={busy || latest ? undefined : "Run the checks"} className={primary("md")}>{busy ? "Running" : latest ? "Run again" : <span>Run <span className="max-sm:hidden">the </span>checks</span>}</button>
    </div>
  );

  // The case that pushed the board hardest is the one worth looking inside.
  const top = (r: SimResult) => Math.max(0, ...r.nodes.map((n) => n.utilisation));
  const busiest = sims.map((sim, i) => ({ sim, tc: ranCases[i] })).sort((a, b) => top(b.sim) - top(a.sim))[0];
  const runsPane = (at: "wide" | "phone") => (
    <div className="@container grid gap-6">
      {at === "phone" && callButton && (
        <div className="flex items-center justify-between gap-3">
          <p className="t-ui">{green ? "Your design held. Say where it breaks, then find out." : "Pick up the call you started."}</p>
          {callButton}
        </div>
      )}
      {latest ? (
        <section aria-labelledby={`results-title-${at}`}>
          <h2 id={`results-title-${at}`} className="t-title">v<span className="num">{latest.n}</span>{before && <span className="t-caption font-normal"> against v<span className="num">{before.n}</span>, in grey</span>}</h2>
          <div className="mt-3"><Results doc={{ ...doc, cases: ranCases }} now={latest} before={before} /></div>
          {sims.some(servedAnything) && ranCases.some((tc) => budgetOf(tc) !== undefined) && <div className="mt-4"><Bill graph={latest.graph} cases={ranCases} labelOf={(id) => labelOf.current(id)} /></div>}
          {busiest && <Workings graph={latest.graph} testCase={busiest.tc} result={busiest.sim} labelOf={(id) => labelOf.current(id)} maxRequests={MAX_REQUESTS} />}
        </section>
      ) : null}
      <section aria-labelledby={`versions-title-${at}`}>
        <h2 id={`versions-title-${at}`} className="t-label text-muted">Versions</h2>
        <div className="mt-1"><Versions list={versions} /></div>
      </section>
    </div>
  );

  return (
    <div data-touring={tour.on || undefined} className="fixed inset-0 z-50 flex flex-col bg-[#f3f5f9]">
      <header className={`flex shrink-0 items-center gap-3 border-b border-grid-major bg-paper py-2 ${EDGE}`}>
        <Link href="/practice/slices" className="flex min-h-11 items-center text-sm font-medium text-accent underline-offset-4 hover:underline">← Slices</Link>
        <p className="t-ui hidden min-w-0 truncate font-medium md:block">{doc.title}</p>
        <div className="ms-auto"><ModeSwitch mode="build" interviewHref={interviewHref} buildHref="#" /></div>
      </header>
      {tour.on && (
        <Guide
          tour={tour} graph={graph} elements={elements} board={board} cases={cases} maxRequests={MAX_REQUESTS} sims={sims} fresh={latest !== undefined && !stale} held={green} busy={busy} error={error}
          onRun={run} onCall={openCall} onEnd={endTour}
          onPane={setTab} onFit={(boxes) => { setTourBoxes(boxes); setRefit((n) => n + 1); }}
        />
      )}
      {/* Phones: one pane at a time. */}
      <div role="tablist" aria-label="Build mode" className="flex shrink-0 gap-1 border-b border-grid-major bg-paper px-3 lg:hidden">
        {([...(tour.on ? [] : ["doc" as const]), "board", "runs", ...(callOpen ? ["call" as const] : [])] as const).map((t) => (
          <button key={t} role="tab" type="button" aria-selected={tab === t} onClick={() => setTab(t)} className={`min-h-11 flex-1 border-b-2 text-sm font-medium ${tab === t ? "border-accent text-ink" : "border-transparent text-muted"}`}>
            {TAB_LABEL[t]}{t === "runs" && versions.length > 0 && ` (${versions.length})`}
          </button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1">
        <aside id="design-doc" className={`${tab === "doc" ? "flex" : "hidden"} ${callOpen || tour.on ? "lg:hidden" : "lg:flex"} ${SIDE}`}>
          <DesignDoc doc={doc} />
        </aside>
        {/* GH-104: the call takes the doc's column (a tab of its own on phones), so the board it is about
            is never covered. Opened once, it stays mounted while put away. */}
        {called && scenario.shift && scenario.product && scenario.slice && (
          <aside id="call-it" aria-label="Call it" className={`${callOpen ? (tab === "call" ? "flex" : "hidden lg:flex") : "hidden"} ${SIDE}`}>
            <div className="-mt-2 mb-2 flex justify-end"><button type="button" onClick={closeCall} className="min-h-11 rounded-md px-3 text-sm font-medium text-accent">Close</button></div>
            <CallIt graph={graph} green={green} cases={doc.cases} shift={scenario.shift} work={scenario.work} problemId={`slice.${scenario.product.id}.${scenario.slice.id}`} variant={scenario.variant?.seed ?? 1} labelOf={(id) => labelOf.current(id)} onBoard={() => { setTab("board"); setRefit((n) => n + 1); }} />
          </aside>
        )}
        <div className={`${tab === "board" ? "flex" : "hidden"} min-h-0 min-w-0 flex-1 flex-col lg:flex`}>
          {/* The board reads the browser's storage as it starts, so it is drawn only in the browser. */}
          <div className="relative flex min-h-0 flex-1 flex-col">
            {mounted ? <Lean on={wide}><BoardScreen scenario={scenario} step="draw" port={port} compact foldDetails={runs} refit={refit} onCrowded={() => { if (!latest || !tray) return false; showTray(false); return true; }} tour={tour.on ? tourBoxes : undefined} /></Lean> : <div className="flex-1 bg-white/60" aria-busy="true" />}
            {!tour.on && graph.edges.length === 0 && (
              <p data-hint className="t-caption pointer-events-none absolute inset-x-0 bottom-48 z-30 lg:bottom-24 mx-auto w-fit max-w-[min(26rem,80%)] rounded-lg border border-grid-major bg-paper px-3 py-2 text-center">
                Click a component to add it, then pick the arrow tool (press 5) and drag from one box to the next.
              </p>
            )}
          </div>
          {/* Capped so the board keeps 500px where the screen allows: below that Excalidraw switches to its
              phone layout, with a bottom bar across the design. */}
          {latest && (
            <section aria-label="Results and versions" className="hidden max-h-[clamp(11rem,calc(100dvh-40rem),38vh)] shrink-0 flex-col border-t border-grid-major bg-paper lg:flex">
              <div className={`flex min-h-10 shrink-0 items-center justify-between gap-3 ${EDGE}`}>
                <h2 className="t-label">Results and versions</h2>
                <div className="flex items-center gap-2 py-1">
                  {callButton}
                  <button type="button" onClick={() => showTray(!tray)} aria-expanded={tray} aria-controls="results-tray" className="min-h-10 rounded-md px-3 text-sm font-medium text-accent">{tray ? "Hide results" : "Show results"}</button>
                </div>
              </div>
              <div id="results-tray" hidden={!tray} className={`min-h-0 overflow-y-auto pb-4 ${EDGE}`}>{runsPane("wide")}</div>
            </section>
          )}
        </div>
        <div className={`${tab === "runs" ? "block" : "hidden"} min-h-0 w-full overflow-y-auto bg-paper p-5 lg:hidden`}>{runsPane("phone")}</div>
        {/* GH-97: B on this board, in a drawer over the right of the screen so the board stays in view. */}
        {bOpen && scenario.product && scenario.slice && (
          <div id="what-about-b" className="fixed inset-x-0 bottom-[4.5rem] top-auto z-40 max-h-[75dvh] overflow-y-auto border-t border-grid-major bg-[#f3f5f9] p-3 shadow-[0_-8px_30px_rgba(20,24,31,0.14)] lg:inset-x-auto lg:bottom-[4.5rem] lg:right-4 lg:top-20 lg:max-h-none lg:w-[30rem] lg:rounded-[12px] lg:border">
            <div className="mb-2 flex justify-end"><button type="button" onClick={() => setDrawer(null)} className="min-h-9 rounded-md px-3 text-sm font-medium text-accent">Close</button></div>
            <WhatAboutB pairs={scenario.pairs} graph={graph} cases={doc.cases} sliceBase={`slice.${scenario.product.id}.${scenario.slice.id}`} seed={scenario.variant?.seed ?? 1} level={doc.level} labelOf={(id) => labelOf.current(id)} onShow={(id) => show.current(id)} />
          </div>
        )}
      </div>
      {runBar}
    </div>
  );
}

function makeHash(g: DesignGraph): string {
  try {
    return graphHash(g);
  } catch {
    return "";
  }
}
