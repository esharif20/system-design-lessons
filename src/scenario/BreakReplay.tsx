"use client";
// Plays a "Break it" probe on the learner's own design: about six seconds from the plain run to the
// probe run, scrubbable, at half, normal or double speed. Reduced motion shows the after state at once.
import { useEffect, useMemo, useRef, useState } from "react";
import "@/src/scene/scene.css";
import type { DesignGraph, SimResult } from "@/src/contracts";
import { Scene } from "@/src/scene/Scene";
import { FAULT_AT, frame, layout } from "./breakScene";
import { useReducedMotion } from "./useReducedMotion";

const PLAY_MS = 6000;
const SPEEDS = [0.5, 1, 2];

export function BreakReplay({ graph, before, after, down, label, labelOf = (id) => id }: { graph: DesignGraph; before: SimResult; after: SimResult; down: string[]; label: string; labelOf?: (id: string) => string }) {
  const reduced = useReducedMotion();
  const [t, setT] = useState(reduced ? 1 : 0);
  const [playing, setPlaying] = useState(!reduced);
  const [speed, setSpeed] = useState(1);
  const raf = useRef(0);
  const { entities, links } = useMemo(() => layout(graph, labelOf), [graph, labelOf]);
  const view = useMemo(() => frame(graph, before, after, down, t), [graph, before, after, down, t]);

  useEffect(() => {
    if (reduced) {
      setT(1);
      setPlaying(false);
    }
  }, [reduced]);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      setT((x) => {
        const next = Math.min(1, x + (dt / PLAY_MS) * speed);
        if (next >= 1) setPlaying(false);
        return next;
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, speed]);

  const phase = t < FAULT_AT ? "Before: your design as it ran" : t < 1 ? `${label}: the load moves` : `After: ${label}`;
  const btn = "min-h-11 border border-neutral-300 bg-white px-3 text-sm hover:border-neutral-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#004add]";
  return (
    <figure className="m-0 mb-3" data-break-replay>
      <div className="relative h-[240px] overflow-hidden border border-neutral-200 bg-white sm:h-[300px]">
        <Scene entities={entities} links={links} view={view} focus={view.show} reduced={reduced} paused={!playing && t < 1} replay={0} maxPackets={24} label={`Your design, ${phase.toLowerCase()}`} />
      </div>
      <figcaption className="mt-2 grid gap-2">
        <p className="text-sm font-medium" aria-live="polite">{phase}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btn} onClick={() => { if (t >= 1) setT(0); setPlaying((p) => !p || t >= 1); }}>{playing ? "Pause" : t >= 1 ? "Replay" : "Play"}</button>
          <label className="flex min-w-0 flex-1 items-center gap-2 text-xs text-neutral-600">
            <span>Before</span>
            <input type="range" min={0} max={100} value={Math.round(t * 100)} onChange={(e) => { setPlaying(false); setT(Number(e.target.value) / 100); }} aria-label="Replay position" className="min-w-0 flex-1 accent-[#004add]" />
            <span>After</span>
          </label>
          <div role="group" aria-label="Replay speed" className="flex gap-1">
            {SPEEDS.map((s) => (
              <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)} className={`${btn} px-2 ${speed === s ? "border-[#004add] text-[#004add]" : ""}`}>{s}×</button>
            ))}
          </div>
        </div>
      </figcaption>
    </figure>
  );
}
