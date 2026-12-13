"use client";
// GH-104 "Call it": the learner commits to a claim about their own design, then the simulator marks
// it. Two calls: where the design breaks and what goes first, and the smallest fix for a shift in the
// load. Runs in the browser worker and goes into the call ledger; nothing here touches a grade.
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { graphHash, type DesignGraph, type SimResult, type TestCase, type Work } from "@/src/contracts";
import { createSimClient, type SimClient } from "@/src/scenario/simClient";
import { opLabel } from "@/src/slices/doc";
import { gbpMonth } from "@/src/slices/format";
import { opRate, peakOf, scaleLoad } from "@/src/slices/patch";
import { BREAK, breakingPoint, runnersOf, type Break, type FailedCheck, type Run, type Runners } from "@/src/slices/sweep";
import { primary } from "@/src/ui/Button";
import { BreakChart } from "./BreakChart";
import { fixDiff, idleWorkers, markFix, shiftCases, type FixVerdict, type Shift } from "./fix";
import { biasLine, calibration, readCalls, recordCalls, scoreCall, type Call, type CallKind } from "./ledger";

type Props = {
  graph: DesignGraph;
  green: boolean; // the board as it stands held every check in its last run
  cases: readonly TestCase[];
  shift: Shift;
  work?: Work; // GH-119: what sets the hit rates on the board
  problemId: string;
  variant: number;
  labelOf: (nodeId: string) => string;
  onBoard?: () => void; // phones: the board is on another tab
  run?: Run | Runners; // tests pass the simulator; the page uses the worker
};
type Claim = { kind: CallKind; predicted: number | string; actual: number | string; missed?: boolean }; // missed: scores 0 whatever the numbers
type Mode = "break" | "fix";
const BILL = "$bill"; // the one answer to "which goes first" that is not a box

const store = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
const pct = (score: number) => `${Math.round(score * 100)}%`;
const hashOf = (g: DesignGraph) => {
  try {
    return graphHash(g);
  } catch {
    return "";
  }
};
// An overloaded box is not a named check: the sentence says what is wrong instead.
const missed = (c: FailedCheck) => (c.busy ? `${c.label}, on “${c.caseLabel}”` : `“${c.label}” failed on “${c.caseLabel}”`);
const why = (e: unknown) => (e instanceof Error ? e.message : "The run failed.");

// The verdict and its chart land below the form; bring them up as they appear.
const intoView = (el: HTMLElement | null) => el?.scrollIntoView?.({ block: "start" });

// The budget of the first case that has one, where it moved with the load (withBudgetFor, src/sim/bill.ts).
const budgetOf = (cases: readonly TestCase[]) => {
  const cap = cases.flatMap((tc) => tc.invariants).find((i) => i.kind === "monthly_cost_below");
  return cap?.kind === "monthly_cost_below" ? gbpMonth(cap.usd) : null;
};
function BudgetLine({ was, now }: { was: readonly TestCase[]; now: readonly TestCase[] }) {
  const [from, to] = [budgetOf(was), budgetOf(now)];
  if (!from || !to || from === to) return null;
  return <p data-budget className="t-caption">At that load the budget is <span className="num">{to}</span> a month, not <span className="num">{from}</span>, because data out grows with traffic.</p>;
}

function Calibration({ calls }: { calls: readonly Call[] }) {
  const { n, meanScore, bias } = calibration(calls);
  const line = biasLine(bias);
  return (
    <p className="t-caption border-t border-grid-major pt-3">
      <span className="num">{n}</span> {n === 1 ? "call" : "calls"} so far, scoring <span className="num">{pct(meanScore)}</span> on average.{line && ` ${line}.`}
    </p>
  );
}

type PartProps = Omit<Props, "run" | "problemId" | "variant"> & { run: Runners; record: (claims: Claim[]) => void; calls: readonly Call[] };

function BreakCall({ graph, green, cases, labelOf, run, record, calls }: PartProps) {
  const ids = useId();
  const [times, setTimes] = useState("");
  const [first, setFirst] = useState("");
  // Committed: the claim and the board it was made about. Set before the run, and never edited after.
  const [locked, setLocked] = useState<{ times: number; first: string; hash: string; names: Record<string, string> } | null>(null);
  const [found, setFound] = useState<Break | null>(null);
  const [error, setError] = useState<string | null>(null);
  const parts = graph.nodes.filter((n) => n.type !== "client"); // a queue that never drains can go first too
  const choices: [string, string][] = [...parts.map((p): [string, string] => [p.id, labelOf(p.id)]), ...(cases.some((tc) => tc.invariants.some((i) => i.kind === "monthly_cost_below")) ? [[BILL, "The monthly bill"] as [string, string]] : [])];
  const n = Number(times);
  const valid = times.trim() !== "" && n >= BREAK.from && n <= BREAK.to && choices.some(([id]) => id === first);

  async function commit(e: FormEvent) {
    e.preventDefault();
    if (!valid || !green || locked) return;
    setLocked({ times: n, first, hash: hashOf(graph), names: Object.fromEntries(choices) });
    setError(null);
    try {
      const b = await breakingPoint(graph, cases, run, n, labelOf);
      setFound(b);
      const claims: Claim[] = [{ kind: "breaking_point", predicted: n, actual: b.at ?? BREAK.to }];
      // Nothing went first on a design that never broke, so that half of the call is not scored.
      const went = b.point.failed?.bill ? BILL : b.point.hottest?.nodeId;
      if (b.at !== null && went) claims.push({ kind: "first_to_fail", predicted: first, actual: went });
      record(claims);
    } catch (err) {
      setError(why(err));
      setLocked(null); // nothing was shown, so the same claim can be committed again
    }
  }
  const again = () => {
    setLocked(null);
    setFound(null);
    setTimes("");
    setFirst("");
  };

  const hot = found?.point.hottest;
  const bill = found?.at != null && found.point.failed?.bill === true;
  const right = found?.at != null && hot && locked?.first === hot.nodeId;
  return (
    <div className="grid gap-4">
      <form onSubmit={commit}>
        <fieldset disabled={locked !== null || !green} className="grid gap-4">
          <legend className="sr-only">Your call</legend>
          <div className="grid gap-1">
            <label htmlFor={`${ids}x`} className="t-label">How many times this load breaks it?</label>
            <div className="flex items-center gap-2">
              <span aria-hidden className="num text-muted">×</span>
              <input id={`${ids}x`} type="number" inputMode="decimal" min={BREAK.from} max={BREAK.to} step={BREAK.step} value={times} onChange={(e) => setTimes(e.target.value)} aria-describedby={`${ids}h`} className="num min-h-11 w-28 rounded-lg border border-grid-major bg-paper px-3 text-base text-ink disabled:bg-page" />
            </div>
            <p id={`${ids}h`} className="t-caption">From {BREAK.from} to {BREAK.to}. It breaks when any check fails, or a part gets more work than it can finish.</p>
          </div>
          <div className="grid gap-1">
            <label htmlFor={`${ids}f`} className="t-label">What goes first?</label>
            <select id={`${ids}f`} value={first} onChange={(e) => setFirst(e.target.value)} className="min-h-11 rounded-lg border border-grid-major bg-paper px-3 text-base text-ink disabled:bg-page">
              <option value="">Choose one</option>
              {/* A locked call keeps the names it was made with, whatever the board does next. */}
              {(locked ? Object.entries(locked.names) : choices).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </div>
          {!locked && <button type="submit" disabled={!valid} className={primary("md")}>Lock it in and run</button>}
        </fieldset>
      </form>
      {!green && !locked && <p className="t-ui text-muted">Run the checks on this board first. A call needs a design that holds.</p>}
      {error && <p role="alert" className="t-ui text-bad">{error}</p>}
      <div aria-live="polite" className="grid gap-4">
        {locked && !found && <p className="t-ui text-muted">Locked in. Raising the load until something fails.</p>}
        {locked && found && (
          <>
            <div ref={intoView} className="grid gap-2">
              <p className="t-title">{found.at === null ? `It still held at ×${BREAK.to}` : <>It broke at <span className="num">×{found.at}</span></>}</p>
              <p className="t-ui">You said <span className="num">×{locked.times}</span>, which scores <span className="num">{pct(scoreCall("breaking_point", locked.times, found.at ?? BREAK.to))}</span>.{found.point.failed?.busy && ` ${found.point.failed.label}${cases.length > 1 ? `, in “${found.point.failed.caseLabel}”` : ""}. Left running, the wait only grows.`}{found.point.failed && !found.point.failed.busy && ` The first check to fail was “${found.point.failed.label}”${cases.length > 1 ? `, in “${found.point.failed.caseLabel}”` : ""}${found.point.failed.backlog ? ", judged over the full load" : ""}.`}</p>
              {bill && (
                <p className="t-ui">
                  <span className={`font-semibold ${locked.first === BILL ? "text-good" : "text-bad"}`}>{locked.first === BILL ? "Right." : "Wrong."}</span>{" "}
                  The monthly bill went over its limit first.{locked.first !== BILL && ` You said ${locked.names[locked.first]}.`}
                </p>
              )}
              {hot && found.at !== null && (
                <p className="t-ui">
                  <span className={`font-semibold ${right ? "text-good" : "text-bad"}`}>{right ? "Right part." : "Wrong part."}</span>{" "}
                  {locked.names[hot.nodeId] ?? hot.nodeId} went first, <span className="num">{Math.round(hot.utilisation * 100)}%</span> busy.{!right && ` You said ${locked.first === BILL ? "the monthly bill" : locked.names[locked.first]}.`}
                </p>
              )}
            </div>
            <BudgetLine was={cases} now={cases.map((tc) => scaleLoad(tc, found.at ?? BREAK.to))} />
            <BreakChart found={found} predicted={locked.times} />
            <Calibration calls={calls} />
            {hashOf(graph) !== locked.hash
              ? <button type="button" onClick={again} className="min-h-11 rounded-lg border border-grid-major text-sm font-semibold hover:border-ink">Call the changed board</button>
              : <p className="t-caption">Change the board to make a new call on it.</p>}
          </>
        )}
      </div>
    </div>
  );
}

function FixCall({ graph, green, cases, shift, work, labelOf, onBoard, run, record, calls }: PartProps) {
  const [from, setFrom] = useState<DesignGraph | null>(null); // the board that held, before the fix
  const [busy, setBusy] = useState(false);
  const [verdict, setVerdict] = useState<{ v: FixVerdict; hash: string; idle: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = cases[0];
  // At the case's busiest moment, which is the load its checks are about.
  const peakRate = opRate(peakOf(base), shift.op);
  const bursts = peakRate > opRate(base, shift.op);
  const rate = (k: number) => Math.round(peakRate * k).toLocaleString("en-GB");
  const changes = from ? fixDiff(from, graph, labelOf, work) : [];
  const done = verdict?.v.ok === true;
  const tried = verdict !== null && verdict.hash === hashOf(graph);

  async function commit() {
    if (!from || busy || done) return;
    setBusy(true);
    setError(null);
    const hash = hashOf(graph);
    try {
      const v = await markFix(from, graph, cases, shift, run, labelOf, work);
      setVerdict({ v, hash, idle: idleWorkers(from, graph) });
      // A rejected fix was a call too: left out, the score would count only the last try.
      record([{ kind: "smallest_fix", predicted: v.changes.length, actual: shift.referenceDiff, missed: !v.ok }]);
    } catch (err) {
      setError(why(err));
    } finally {
      setBusy(false);
    }
  }
  const again = () => {
    setFrom(null);
    setVerdict(null);
  };

  const v = verdict?.v;
  const idle = verdict && verdict.idle > 0 && <p className="t-ui"><span className="num">{verdict.idle}</span>{verdict.idle === 1 ? " of these workers has no partition to read, so it sits idle." : " of these workers have no partition to read, so they sit idle."}</p>;
  return (
    <div className="grid gap-4">
      <div className="grid gap-1">
        <p className="t-ui font-semibold">{shift.label}</p>
        <p className="t-ui">{opLabel(shift.op)} goes from <span className="num">{rate(1)}</span> to <span className="num">{rate(shift.factor)}</span> a second{bursts && " at the busiest moment"}. Change as little as you can so your design holds this load and the one it already held.</p>
        <p className="t-caption">Each box added or removed and each setting changed counts as one. Arrows are free. A queue you add has to keep up with what arrives.</p>
        <BudgetLine was={cases} now={shiftCases(cases, shift)} />
      </div>
      {!from && (green
        ? <button type="button" onClick={() => setFrom(graph)} className={primary("md")}>Start from this board</button>
        : <p className="t-ui text-muted">Run the checks on this board first. A fix starts from a design that holds.</p>)}
      {from && !done && (
        <div className="grid gap-3">
          <div>
            <p className="t-label">{changes.length === 0 ? "No changes yet. Edit the board, then commit." : <><span className="num">{changes.length}</span> {changes.length === 1 ? "change" : "changes"} so far</>}</p>
            {changes.length > 0 && <ul className="t-caption mt-1 grid gap-0.5">{changes.map((c, i) => <li key={i}>{c.text}</li>)}</ul>}
          </div>
          {onBoard && <button type="button" onClick={onBoard} className="min-h-11 rounded-lg border border-grid-major text-sm font-semibold hover:border-ink lg:hidden">Go to the board</button>}
          <button type="button" onClick={commit} disabled={busy || tried} className={primary("md")}>{busy ? "Running both loads" : "Commit this fix"}</button>
        </div>
      )}
      {error && <p role="alert" className="t-ui text-bad">{error}</p>}
      <div aria-live="polite" className="grid gap-4">
        {v && !v.ok && (
          <>
          <div className="grid gap-1">
            <p className="t-ui"><span className="font-semibold text-bad">{v.broke === "original" ? "Rejected: it breaks the original load." : "Not fixed yet."}</span> {missed(v.check)}.</p>
            {idle}
            <p className="t-caption">This try scores <span className="num">0%</span>. Change the board and commit again.</p>
          </div>
          <Calibration calls={calls} />
          </>
        )}
        {v?.ok && (
          <>
            <div className="grid gap-2">
              <p className="t-title">{v.changes.length === 0 ? "It holds with nothing to count" : <>It holds with <span className="num">{v.changes.length}</span> {v.changes.length === 1 ? "change" : "changes"}</>}</p>
              <p className="t-ui">The reference fix needs <span className="num">{shift.referenceDiff}</span>, so yours scores <span className="num">{pct(scoreCall("smallest_fix", v.changes.length, shift.referenceDiff))}</span>.</p>
              {v.changes.length > 0 && <ul className="t-caption grid gap-0.5">{v.changes.map((c, i) => <li key={i}>{c}</li>)}</ul>}
              {idle}
              {v.price && <p className="t-ui">{v.price}</p>}
              {v.changes.length > shift.referenceDiff && (
                <p className="t-ui">{v.spare.length > 0 ? <>Extra: {v.spare.join("; ")}. It still holds without {v.spare.length === 1 ? "that one" : "any one of those"}.</> : "None of these can be dropped on its own. A smaller fix takes a different approach."}</p>
              )}
            </div>
            <Calibration calls={calls} />
            {green && verdict && <button type="button" onClick={again} className="min-h-11 rounded-lg border border-grid-major text-sm font-semibold hover:border-ink">Try another fix from this board</button>}
          </>
        )}
      </div>
    </div>
  );
}

export function CallIt({ problemId, variant, run, ...rest }: Props) {
  const [mode, setMode] = useState<Mode>("break");
  // The card only ever mounts in the browser, opened by a press, so the ledger is read as state starts.
  const [calls, setCalls] = useState<Call[]>(() => {
    const s = typeof window === "undefined" ? null : store();
    return s ? readCalls(s) : [];
  });
  const sim = useRef<SimClient | null>(null);
  useEffect(() => {
    if (run) return;
    sim.current = createSimClient(() => new Worker(new URL("../../sim/worker.ts", import.meta.url), { type: "module" }));
    return () => sim.current?.dispose();
  }, [run]);
  const runner = useMemo<Runners>(() => (run ? runnersOf(run) : {
    simulate: (graph, testCase, maxRequests) => sim.current!.run<SimResult>({ kind: "simulate", graph, testCase, opts: { maxRequests } }),
    analyse: (graph, testCase) => sim.current!.run<SimResult>({ kind: "analyse", graph, testCase }),
  }), [run]);

  function record(claims: Claim[]) {
    const at = new Date().toISOString();
    const made = claims.map(({ missed: zero, ...c }) => ({ ...c, id: `${problemId}:${c.kind}:${at}`, problemId, variant, seed: rest.cases[0].seed, score: zero ? 0 : scoreCall(c.kind, c.predicted, c.actual), at }));
    const s = store();
    // Written here, not in a state updater: Strict Mode runs those twice.
    if (s) setCalls(recordCalls(s, made));
    else setCalls((old) => [...old, ...made]);
  }
  const part = { ...rest, run: runner, record, calls };
  return (
    <section aria-labelledby="call-title" className="grid gap-4">
      <header>
        <h2 id="call-title" className="t-title">Call it</h2>
        <p className="t-caption">Commit to a claim about your design, then the simulator marks it. Calls stay in this browser.</p>
      </header>
      <div role="group" aria-label="Kind of call" className="flex gap-1">
        {([["break", "Breaking point"], ["fix", "Smallest fix"]] as const).map(([m, label]) => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={`min-h-11 flex-1 rounded-md px-2.5 text-sm ${mode === m ? "bg-[#eef2f8] font-semibold text-ink" : "text-muted hover:text-ink"}`}>{label}</button>
        ))}
      </div>
      {/* Both stay mounted: a fix in progress survives a look at the other call. */}
      <div hidden={mode !== "break"}><BreakCall {...part} /></div>
      <div hidden={mode !== "fix"}><FixCall {...part} /></div>
    </section>
  );
}
