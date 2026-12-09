"use client";

import { useEffect, useState } from "react";

export function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(mq.matches);
    const on = () => setR(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return r;
}

// 0 -> 1 over durationMs, restarting when `key` changes. Jumps straight to 1 with reduced motion.
export function useReplay(key: unknown, durationMs = 1600) {
  const reduced = useReducedMotion();
  const [t, setT] = useState(1);
  useEffect(() => {
    if (reduced) {
      setT(1);
      return;
    }
    let raf = 0;
    const start = performance.now();
    setT(0);
    const tick = (now: number) => {
      const x = Math.min(1, (now - start) / durationMs);
      setT(1 - (1 - x) ** 2);
      if (x < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [key, durationMs, reduced]);
  return t;
}

export function Slider({ label, value, min, max, step, onChange, format }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format: (v: number) => string }) {
  return (
    <label className="flex items-center gap-3 text-sm">
      <span className="w-24 shrink-0 text-muted sm:w-32">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="min-w-0 flex-1 accent-[#004add]" />
      <span className="num w-20 text-right sm:w-24">{format(value)}</span>
    </label>
  );
}

export const Readout = ({ label, value, tone }: { label: string; value: string; tone?: "bad" | "good" }) => (
  <div>
    <div className="text-xs text-muted">{label}</div>
    <div className={`num text-lg ${tone === "bad" ? "text-bad" : tone === "good" ? "text-good" : ""}`}>{value}</div>
  </div>
);

export const fmtInt = (n: number) => Math.round(n).toLocaleString("en-GB");
export const fmtMs = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);
export const fmtPct = (u: number) => `${Math.round(u * 100)}%`;

// A horizontal bar for a utilisation: fills to 100% then turns red.
export function UtilBar({ label, u }: { label: string; u: number }) {
  const hot = u >= 1;
  return (
    <div>
      <div className="flex justify-between text-xs"><span className="text-muted">{label}</span><span className={`num ${hot ? "text-bad" : ""}`}>{fmtPct(u)}</span></div>
      <div className="mt-1 h-2 bg-grid-major"><div className={`h-2 transition-[width] duration-150 ${hot ? "bg-bad" : "bg-accent"}`} style={{ width: `${Math.min(1, u) * 100}%` }} /></div>
    </div>
  );
}
