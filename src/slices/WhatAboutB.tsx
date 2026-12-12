"use client";
// GH-97 "What about B?": the interviewer offers the other side of a choice; the learner predicts,
// then B is applied to their own board and both run on the same seeds, followed by a sweep to the
// flip point. The choice goes into the ledger. Practice only: nothing here grades or records.
import { gbpMonth } from "@/src/contracts/money";
import { useEffect, useMemo, useRef, useState } from "react";
import { type DesignGraph, type Level, type Pair, type SimResult, type TestCase } from "@/src/contracts";
import { ms } from "@/src/scenario/runs";
import { createSimClient, type SimClient } from "@/src/scenario/simClient";
import { primary } from "@/src/ui/Button";
import { readLedger, recheck, recordChoice, type Choice } from "./ledger";
import { opRate } from "./patch";
import { duel, roundRate, sharedBottleneck, type Duel, type Runners, type Side, type SweepPoint, type Winner } from "./sweep";

type Props = {
  pairs: readonly Pair[];
  graph: DesignGraph;
  cases: readonly TestCase[];
  sliceBase: string;
  seed: number;
  level: Level;
  labelOf: (nodeId: string) => string;
  onShow?: (nodeId: string) => void;
  run?: Runners; // tests pass the simulator; the page uses the worker
};

const store = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
const num = (n: number) => n.toLocaleString("en-GB");

function SideCell({ s }: { s: Side }) {
  return (
    <td className="py-1.5 pe-3 align-top">
      <span className={`font-semibold ${s.met === s.total ? "text-good" : "text-bad"}`}>{s.met === s.total ? "Held" : `${s.met} of ${s.total}`}</span>
      <span className="t-caption block num">p99 {ms(s.p99Ms)} · {gbpMonth(s.costUsd)}/mo</span>
    </td>
  );
}

// The sweep as a strip of points: each says who won at that rate, with this variant's rate marked.
function SweepStrip({ points, now, unit }: { points: SweepPoint[]; now: number; unit: string }) {
  const lo = points[0].x;
  const hi = points.at(-1)!.x;
  const pos = (x: number) => `${((x - lo) / (hi - lo)) * 100}%`;
  const fill: Record<Winner, string> = { a: "bg-ink", b: "bg-accent", tie: "bg-faint" };
  return (
    <figure className="mt-3" aria-label={`Who wins from ${num(lo)} to ${num(hi)} ${unit}`}>
      <div className="relative mx-2 h-8">
        <div aria-hidden className="absolute inset-x-0 top-1/2 h-px bg-grid-major" />
        {points.map((p) => (
          <span key={p.x} title={`${num(p.x)}: ${p.winner === "tie" ? "level" : p.winner.toUpperCase()}`} className={`absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-paper ${fill[p.winner]}`} style={{ left: pos(p.x) }} />
        ))}
        {now >= lo && now <= hi && <span aria-hidden className="absolute top-0 h-full w-px -translate-x-1/2 bg-gold" style={{ left: pos(now) }} />}
      </div>
      <figcaption className="t-caption mt-1 flex justify-between gap-2">
        <span className="num">{num(lo)}</span>
        <span><span className="inline-block size-2 rounded-full bg-ink" /> A · <span className="inline-block size-2 rounded-full bg-accent" /> B · <span className="inline-block h-2 w-px bg-gold" /> this variant</span>
        <span className="num">{num(hi)} {unit}</span>
      </figcaption>
      <table className="sr-only"><tbody>{points.map((p) => <tr key={p.x}><td>{num(p.x)}</td><td>{p.winner}</td></tr>)}</tbody></table>
    </figure>
  );
}

export function WhatAboutB({ pairs, graph, cases, sliceBase, seed, level, labelOf, onShow, run }: Props) {
  const [pick, setPick] = useState(0);
  const pair = pairs[pick];
  const [predicted, setPredicted] = useState<"a" | "b" | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ duel?: Duel; miss?: { why: string; nodeIds: string[] } } | null>(null);
  // The card only ever mounts in the browser (the reason step and build mode's drawer), so the ledger
  // is read as the state is created. A new slice remounts it (keyed by the page).
  const [ledger, setLedger] = useState<Record<string, Choice>>(() => {
    const s = typeof window === "undefined" ? null : store();
    return s ? readLedger(s, sliceBase) : {};
  });
  const [error, setError] = useState<string | null>(null);
  const sim = useRef<SimClient | null>(null);
  useEffect(() => {
    if (run) return;
    sim.current = createSimClient(() => new Worker(new URL("../sim/worker.ts", import.meta.url), { type: "module" }));
    return () => sim.current?.dispose();
  }, [run]);
  const runner: Runners = useMemo(
    () => run ?? {
      simulate: (g, tc, maxRequests) => sim.current!.run<SimResult>({ kind: "simulate", graph: g, testCase: tc, opts: { maxRequests } }),
      analyse: (g, tc) => sim.current!.run<SimResult>({ kind: "analyse", graph: g, testCase: tc }),
    },
    [run],
  );

  if (!pair) return null;
  const prior = ledger[pair.id];
  // This variant's number, known before any run, so the ledger can ask its question first.
  const base = cases.find((tc) => !tc.schedule && tc.failures.length === 0) ?? cases[0];
  const nowValue = pair.sweep && base ? roundRate(opRate(base, pair.sweep.op)) : undefined;
  const again = prior ? recheck(prior, nowValue, seed) : null;
  const choose = (i: number) => { setPick(i); setPredicted(null); setResult(null); setError(null); };

  async function go() {
    setBusy(true);
    setError(null);
    try {
      const out = await duel(graph, pair, cases, runner);
      setResult(out.patched.ok ? { duel: out.duel } : { miss: { why: out.patched.why, nodeIds: out.patched.nodeIds } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The run failed.");
    } finally {
      setBusy(false);
    }
  }
  function keep(choice: "a" | "b") {
    const d = result?.duel;
    const s = store();
    if (!d || !predicted || !s) return;
    setLedger(recordChoice(s, sliceBase, { pairId: pair.id, choice, predicted, winner: d.winner, flip: d.sweep?.flip ?? null, valueAtChoice: d.sweep?.now, unit: d.sweep?.unit, seed, level, at: new Date().toISOString() }));
  }

  const d = result?.duel;
  const flip = d?.sweep?.flip;
  const allTie = d && (d.winner === "tie" || d.sweep?.points.every((p) => p.winner === "tie"));
  const stuck = d && allTie ? sharedBottleneck(d.cases) : null;
  return (
    <section aria-labelledby="b-title" className="grid gap-3 rounded-[10px] border border-grid-major bg-paper p-4">
      <header>
        <h2 id="b-title" className="t-title">What about B?</h2>
        <p className="t-caption">Practice on your own board: B&rsquo;s runs never change your grade or your attempt record.</p>
      </header>
      {pairs.length > 1 && (
        <div role="tablist" aria-label="Choices" className="flex flex-wrap gap-1">
          {pairs.map((p, i) => (
            <button key={p.id} role="tab" type="button" aria-selected={i === pick} onClick={() => choose(i)} className={`min-h-9 rounded-md px-2.5 text-sm ${i === pick ? "bg-[#eef2f8] font-semibold text-ink" : "text-muted hover:text-ink"}`}>{p.b.title}</button>
          ))}
        </div>
      )}
      <dl className="t-ui grid gap-2">
        <div><dt className="font-semibold">A · {pair.a.title}</dt><dd className="text-muted">{pair.a.md}</dd></div>
        <div><dt className="font-semibold">B · {pair.b.title}</dt><dd className="text-muted">{pair.b.md}</dd></div>
      </dl>
      {again && <p className="t-ui rounded-md bg-[#fbf6e9] px-3 py-2">{again}</p>}
      {!d && !result?.miss && (
        <fieldset className="grid gap-2">
          <legend className="t-label">On your board, which wins?</legend>
          <div className="flex gap-2">
            {(["a", "b"] as const).map((x) => (
              <button key={x} type="button" aria-pressed={predicted === x} onClick={() => setPredicted(x)} className={`min-h-11 flex-1 rounded-lg border text-sm font-semibold ${predicted === x ? "border-accent bg-[#eef2f8] text-accent" : "border-grid-major text-ink hover:border-ink"}`}>{x.toUpperCase()}</button>
            ))}
          </div>
          <button type="button" disabled={!predicted || busy || graph.nodes.length === 0} onClick={go} className={primary("md")}>{busy ? "Running A and B" : "Run A and B"}</button>
          {pair.sweep && <p className="t-caption">Both run on every case on the same seeds. Then the steady-state model tries {pair.sweep.steps} rates from {num(pair.sweep.from)} to {num(pair.sweep.to)} {pair.sweep.unit} to find the flip point, once queues have settled.</p>}
        </fieldset>
      )}
      {error && <p className="t-ui text-bad">{error}</p>}
      {result?.miss && (
        <div className="t-ui grid gap-1" role="status">
          <p className="font-medium text-[#9a3412]">B cannot go on this board. {result.miss.why}</p>
          {result.miss.nodeIds.length > 0 && onShow && (
            <p className="t-caption flex flex-wrap gap-x-2">Show: {result.miss.nodeIds.map((id) => <button key={id} type="button" onClick={() => onShow(id)} className="text-accent underline underline-offset-2 hover:text-ink">{labelOf(id)}</button>)}</p>
          )}
          <button type="button" onClick={() => setResult(null)} className="t-caption justify-self-start text-accent underline underline-offset-2">Try again after changing the board</button>
        </div>
      )}
      {d && (
        <div className="grid gap-3" aria-live="polite">
          <p className="t-ui"><span className="font-semibold">{d.winner === "tie" ? "Level." : `${d.winner.toUpperCase()} wins on your board.`}</span> {predicted && d.winner !== "tie" && (predicted === d.winner ? "As you predicted." : "Not what you predicted.")}</p>
          {stuck && (
            <p className="t-ui rounded-md bg-[#fbf6e9] px-3 py-2">
              Why level: A and B both fail while <span className="font-semibold">{labelOf(stuck.nodeId)}</span> is at <span className="num">{num(Math.round(stuck.utilisation * 100))}%</span> busy under each. Scale {labelOf(stuck.nodeId)} first, then run again to see where B pulls ahead.
            </p>
          )}
          <table className="t-ui w-full">
            <thead><tr className="t-caption text-start"><th className="pb-1 pe-3 text-start font-normal">Case</th><th className="pb-1 pe-3 text-start font-normal">A</th><th className="pb-1 text-start font-normal">B</th></tr></thead>
            <tbody>
              {d.cases.map((c) => (
                <tr key={c.caseId} className="border-t border-grid-fine">
                  <td className="py-1.5 pe-3 align-top">{c.label}</td>
                  <SideCell s={c.a} />
                  <SideCell s={c.b} />
                </tr>
              ))}
            </tbody>
          </table>
          {d.sweep && (
            <div>
              <p className="t-ui font-semibold">
                {flip ? `${flip.winner.toUpperCase()} wins above ${num(flip.above)} ${d.sweep.unit}.` : `No flip between ${num(d.sweep.points[0].x)} and ${num(d.sweep.points.at(-1)!.x)} ${d.sweep.unit} on your board.`}
              </p>
              <p className="t-caption">This variant runs at {num(d.sweep.now)} {d.sweep.unit}. {pair.flipMd}</p>
              <SweepStrip points={d.sweep.points} now={d.sweep.now} unit={d.sweep.unit} />
            </div>
          )}
          {!d.sweep && <p className="t-caption">{pair.flipMd}</p>}
          <fieldset className="grid gap-2 border-t border-grid-major pt-3">
            <legend className="t-label">Which do you choose here?</legend>
            <div className="flex gap-2">
              {(["a", "b"] as const).map((x) => (
                <button key={x} type="button" aria-pressed={ledger[pair.id]?.seed === seed && ledger[pair.id]?.choice === x} onClick={() => keep(x)} className="min-h-11 flex-1 rounded-lg border border-grid-major text-sm font-semibold hover:border-ink aria-pressed:border-accent aria-pressed:text-accent">{x === "a" ? pair.a.title : pair.b.title}</button>
              ))}
            </div>
            <p className="t-caption">Kept in this browser with the number it was made at; a later variant asks whether it still holds.</p>
          </fieldset>
        </div>
      )}
    </section>
  );
}
