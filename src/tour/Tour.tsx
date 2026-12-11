"use client";
// The five-step walkthrough (GH-107): a spotlight and a short caption over a real, pre-drawn design on
// the real board, a pre-filled call, a real run in the sim worker, and a verdict. Nothing here calls a
// model or saves a call; the tour never touches a learner's own board or record.
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DesignGraph, SimResult, TestCase } from "@/src/contracts";
import { SLICE_HREF } from "@/src/home/loop";
import { useMedia } from "@/src/home/useMedia";
import { createSimClient, type SimClient } from "@/src/scenario/simClient";
import { primary } from "@/src/ui/Button";
import CountUp from "@/src/ui/bits/CountUp";
import SpotlightCard from "@/src/ui/bits/SpotlightCard";
import { TourChart } from "./TourChart";
import { STEPS, TOUR_CALL, clampStep } from "./steps";
import { dismissTour } from "./storage";
import TourBoard from "./TourBoard";
import { graphToElements } from "@/src/whiteboard/palette";
import { pathPreview, readBack } from "@/src/whiteboard/read/readBack";
import type { CanvasElement } from "@/src/whiteboard/types";
import { findBreak, judge, TOUR_REQUESTS, type Breaking, type Point } from "./tourModel";

export type TourProps = { graph: DesignGraph; testCase: TestCase; onClose: () => void };
type Ran = { sim: SimResult; breaking: Breaking; points: Point[] };

const REDUCED = "(prefers-reduced-motion: reduce)";
const makeWorker = () => (typeof Worker === "undefined" ? null : new Worker(new URL("../sim/worker.ts", import.meta.url), { type: "module" }));

export function Tour({ graph, testCase, onClose }: TourProps) {
  const reduced = useMedia(REDUCED);
  const [i, setI] = useState(0);
  const [ran, setRan] = useState<Ran | null>(null);
  const [failed, setFailed] = useState(false);
  const started = useRef(false);
  const sim = useRef<SimClient | null>(null);
  const step = STEPS[i];
  const label = (id: string) => graph.nodes.find((n) => n.id === id)?.label ?? id;

  useEffect(() => {
    sim.current = createSimClient(makeWorker);
    return () => sim.current?.dispose();
  }, []);

  // The run starts when the visitor reaches it, once, on the real engine.
  useEffect(() => {
    if (step.id !== "run" || started.current || !sim.current) return;
    started.current = true;
    const c = sim.current;
    (async () => {
      const first = await c.run<SimResult>({ kind: "simulate", graph, testCase, opts: { maxRequests: TOUR_REQUESTS } });
      const { breaking, points } = await findBreak(graph, testCase, (g, tc) => c.run<SimResult>({ kind: "analyse", graph: g, testCase: tc }));
      setRan({ sim: first, breaking, points });
    })().catch(() => setFailed(true));
  }, [step.id, graph, testCase]);

  const close = () => {
    dismissTour();
    onClose();
  };
  const verdict = useMemo(() => (ran ? judge(TOUR_CALL, ran.breaking) : null), [ran]);
  const last = i === STEPS.length - 1;
  const waiting = step.id === "run" && !ran && !failed;
  const ops = testCase.load.operations;
  const paths = useMemo(() => pathPreview(graph, ops), [graph, ops]);
  // The same words as the chips on the board, listed here too: on a phone the chips are too small to
  // sit over the drawing, and a list is easier to read aloud.
  const boxes = useMemo(() => readBack(graphToElements(graph, { labels: true }) as unknown as CanvasElement[], graph, ops).filter((m) => m.kind === "node"), [graph, ops]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowRight" && !waiting) setI((n) => clampStep(n + 1));
      if (e.key === "ArrowLeft") setI((n) => clampStep(n - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const num = (n: number) => (reduced ? <span className="num">{n}</span> : <CountUp to={n} duration={0.8} className="num" />);
  const actual = ran?.breaking.at ?? null;

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-label="Tour of the practice loop" data-motion={reduced ? "none" : "full"}>
      <header className="tour-head">
        <p className="tour-count"><span className="num">{i + 1}</span> of <span className="num">{STEPS.length}</span></p>
        <ol className="tour-dots" aria-label="Steps">
          {STEPS.map((s, n) => (
            <li key={s.id} aria-current={n === i ? "step" : undefined} data-done={n < i || undefined} />
          ))}
        </ol>
        <button type="button" className="tour-skip" onClick={close}>Skip the tour</button>
      </header>

      <div className="tour-body">
        <TourBoard graph={graph} ops={ops} showReadBack={step.id === "understood"} highlight={step.id === "draw" ? "cache" : undefined} reduced={reduced} />

        <SpotlightCard className="tour-card" spotlightColor="rgba(0, 74, 221, 0.12)" theme="light">
          <h2 className="tour-title">{step.title}</h2>
          <p className="tour-caption">{step.caption}</p>

          {step.id === "understood" && (
            <ul className="tour-paths" aria-label="Boxes it recognised">
              {boxes.map((m) => <li key={m.elementId}>{m.text}</li>)}
            </ul>
          )}
          {step.id === "understood" && (
            <ul className="tour-paths" aria-label="How each request travels">
              {paths.map((p) => (
                <li key={p.op}><b>{p.op}</b> <span>({p.kind})</span>: {p.path}</li>
              ))}
            </ul>
          )}

          {(step.id === "call" || step.id === "run" || step.id === "verdict") && (
            <dl className="tour-call" aria-label="The call">
              <div><dt>It breaks at</dt><dd className="num">×{TOUR_CALL.at}</dd></div>
              <div><dt>First to fail</dt><dd>{label(TOUR_CALL.first)}</dd></div>
              <div className="tour-lock"><dt className="sr-only">State</dt><dd>{step.id === "call" ? "Pre-filled for the tour" : "Locked before the run"}</dd></div>
            </dl>
          )}

          {step.id === "run" && (
            <div className="tour-run" aria-live="polite">
              {failed && <p className="tour-bad">The simulator did not start here. Skip ahead; the practice page runs it for real.</p>}
              {waiting && <p>Running <span className="num">{TOUR_REQUESTS.toLocaleString("en-GB")}</span> requests, then raising the load…</p>}
              {ran && (
                <>
                  <p>At ×1, <span className="num">{ran.sim.invariants.filter((c) => c.pass).length}</span> of <span className="num">{ran.sim.invariants.length}</span> checks hold.</p>
                  <TourChart points={ran.points} predicted={TOUR_CALL.at} actual={actual} />
                </>
              )}
            </div>
          )}

          {step.id === "verdict" && ran && verdict && actual !== null && (
            <div className="tour-verdict" aria-live="polite">
              <p className="tour-big">Breaks at ×{num(actual)}, first at <b>{label(ran.breaking.at === null ? "" : ran.breaking.first)}</b>.</p>
              <p>You said ×<span className="num">{TOUR_CALL.at}</span>, first at {label(TOUR_CALL.first)}. {verdict.line}</p>
              <TourChart points={ran.points} predicted={TOUR_CALL.at} actual={actual} />
              <p className="tour-calib">Calibration: <span className="num">{verdict.firstRight ? 1 : 0}</span> of <span className="num">1</span> boxes right, breaking point <span className="num">{Math.abs(verdict.gap)}</span> off. A tour call is not saved; yours build a running score.</p>
            </div>
          )}

          <div className="tour-nav">
            <button type="button" className="tour-back" onClick={() => setI((n) => clampStep(n - 1))} disabled={i === 0}>Back</button>
            {last ? (
              <Link href={SLICE_HREF} className={primary("md")} onClick={close}>Try it on your own board</Link>
            ) : (
              <button type="button" className={primary("md")} onClick={() => setI((n) => clampStep(n + 1))} disabled={waiting}>{step.id === "call" ? "Lock it and run" : "Next"}</button>
            )}
          </div>
        </SpotlightCard>
      </div>
    </div>
  );
}
