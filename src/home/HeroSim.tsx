"use client";

import { useEffect, useRef, useState } from "react";
import {
  MINI_GRAPH,
  RPS_RANGE,
  buildReplay,
  dotLifeMs,
  dotPosition,
  liveStats,
  type LiveStats,
  type Replay,
} from "./miniSim";

const INK = "#14181f";
const MUTED = "#5e6e82";
const MAJOR = "#d4dce8";
const ACCENT = "#004add";
const BAD = "#c2410c";
const H = 220;
const NODE_W = 96;
const SHORT: Record<string, string> = { client: "Client", lb: "LB", app: "App", db: "DB" };
const NODE_H = 76;

type Dot = { born: number; life: number; slow: boolean };

const fmtMs = (ms: number) => (ms >= 10_000 ? `${(ms / 1000).toFixed(0)} s` : ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);

export function HeroSim() {
  const [rps, setRps] = useState<number>(RPS_RANGE.start);
  const [stats, setStats] = useState<LiveStats>(() => liveStats(RPS_RANGE.start));
  const canvas = useRef<HTMLCanvasElement>(null);
  const p99El = useRef<HTMLSpanElement>(null);
  const live = useRef({ rps: RPS_RANGE.start as number, stats, replay: null as Replay | null, shownP99: stats.p99Ms });
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  // Slider: numbers come from analyse() at once; the replay behind the dots is a DES run, a moment later.
  function onSlide(v: number) {
    setRps(v);
    const s = liveStats(v);
    setStats(s);
    live.current.rps = v;
    live.current.stats = s;
  }
  useEffect(() => {
    const id = setTimeout(() => {
      live.current.replay = buildReplay(rps);
    }, 120);
    return () => clearTimeout(id);
  }, [rps]);

  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const dots: Dot[] = [];
    let w = 0;
    let nw: number = NODE_W; // node width: shrinks on a phone so four boxes fit
    let raf = 0;
    let last = performance.now();
    let carry = 0;
    let pool = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      w = cv.clientWidth;
      nw = Math.max(48, Math.min(NODE_W, (w - 24) / 4 - 8));
      cv.width = w * dpr;
      cv.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(() => {
      resize();
      if (reduced) draw(performance.now());
    });
    ro.observe(cv);

    const xs = () => MINI_GRAPH.nodes.map((_, i) => 24 + nw / 2 + (i * (w - 48 - nw)) / (MINI_GRAPH.nodes.length - 1));
    const cy = H / 2;

    function draw(now: number) {
      const { stats: st } = live.current;
      ctx!.clearRect(0, 0, w, H);
      const x = xs();
      ctx!.lineWidth = 1;
      ctx!.strokeStyle = MAJOR;
      ctx!.beginPath();
      ctx!.moveTo(x[0], cy);
      ctx!.lineTo(x[x.length - 1], cy);
      ctx!.stroke();
      MINI_GRAPH.nodes.forEach((n, i) => {
        const u = st.util[n.id] ?? 0;
        const hot = u >= 1;
        ctx!.fillStyle = "#fcfdff";
        ctx!.strokeStyle = hot ? BAD : INK;
        ctx!.lineWidth = hot ? 2 : 1;
        ctx!.fillRect(x[i] - nw / 2, cy - NODE_H / 2, nw, NODE_H);
        ctx!.strokeRect(x[i] - nw / 2 + 0.5, cy - NODE_H / 2 + 0.5, nw - 1, NODE_H - 1);
        ctx!.fillStyle = INK;
        ctx!.font = "500 12px var(--font-inter), system-ui, sans-serif";
        ctx!.textAlign = "center";
        ctx!.fillText(nw < 80 ? SHORT[n.id] ?? n.id : n.label ?? n.id, x[i], cy - 12);
        if (n.id !== "client") {
          // utilisation bar, filled to 100% and then flagged
          const bw = nw - 20;
          ctx!.fillStyle = MAJOR;
          ctx!.fillRect(x[i] - bw / 2, cy + 4, bw, 4);
          ctx!.fillStyle = hot ? BAD : ACCENT;
          ctx!.fillRect(x[i] - bw / 2, cy + 4, bw * Math.min(1, u), 4);
          ctx!.fillStyle = hot ? BAD : MUTED;
          ctx!.font = "11px var(--font-jetbrains-mono), ui-monospace, monospace";
          ctx!.fillText(`${Math.round(u * 100)}%`, x[i], cy + 26);
        }
      });
      // dots
      const waiting: Dot[] = [];
      for (const d of dots) {
        const t = now - d.born;
        const p = dotPosition(d.life, t);
        const i = Math.min(2, Math.floor(p));
        const px = x[i] + (x[i + 1] - x[i]) * (p - i);
        let py = cy - NODE_H / 2 - 12;
        if (p >= 2.69 && p <= 2.71) {
          py -= waiting.length * 7;
          waiting.push(d);
        }
        ctx!.fillStyle = d.slow ? BAD : ACCENT;
        ctx!.beginPath();
        ctx!.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx!.fill();
      }
    }

    function setP99(v: number) {
      if (p99El.current) p99El.current.textContent = fmtMs(v);
    }

    function frame(now: number) {
      const dt = Math.min(100, now - last);
      last = now;
      const { replay, rps: r, stats: st } = live.current;
      // about one dot per 25 requests a second keeps the screen readable
      carry += (r / 25) * (dt / 1000);
      while (carry >= 1 && replay && replay.latenciesMs.length) {
        carry -= 1;
        const lat = replay.latenciesMs[pool++ % replay.latenciesMs.length];
        const med = replay.latenciesMs[replay.latenciesMs.length >> 1];
        dots.push({ born: now, life: dotLifeMs(lat), slow: lat > Math.max(3 * med, st.p50Ms * 3) });
      }
      for (let i = dots.length - 1; i >= 0; i--) if (now - dots[i].born > dots[i].life) dots.splice(i, 1);
      const sp = live.current;
      sp.shownP99 += (st.p99Ms - sp.shownP99) * Math.min(1, dt / 120);
      setP99(sp.shownP99);
      draw(now);
      raf = requestAnimationFrame(frame);
    }

    if (reduced) {
      // One still frame: a few dots spread along the path, no loop.
      const replay = buildReplay(live.current.rps);
      live.current.replay = replay;
      replay.latenciesMs.slice(0, 8).forEach((lat, i) => dots.push({ born: -i * 140, life: dotLifeMs(lat) + 800 + i * 140, slow: false }));
      setP99(live.current.stats.p99Ms);
      draw(0);
    } else {
      raf = requestAnimationFrame(frame);
    }
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [reduced]);

  useEffect(() => {
    if (reduced && p99El.current) p99El.current.textContent = fmtMs(stats.p99Ms);
  }, [reduced, stats]);

  const hot = stats.saturated;
  return (
    <figure className="box p-4" aria-label="Live mini simulation">
      <div className="mb-2 flex items-baseline justify-between text-sm">
        <span className="text-muted">client → load balancer → app → database</span>
        <span className="num">
          p99 <span ref={p99El} className={hot ? "text-bad" : "text-accent"}>{fmtMs(stats.p99Ms)}</span>
        </span>
      </div>
      <canvas ref={canvas} className="block w-full" style={{ height: H }} role="img" aria-label={`Requests flowing through four components at ${rps} requests a second`} />
      <label className="mt-3 flex items-center gap-3 text-sm">
        <span className="text-muted">Load</span>
        <input
          type="range"
          min={RPS_RANGE.min}
          max={RPS_RANGE.max}
          step={5}
          value={rps}
          onChange={(e) => onSlide(Number(e.target.value))}
          className="flex-1 accent-[#004add]"
        />
        <span className="num w-20 text-right">{rps} req/s</span>
      </label>
      <p className="mt-2 text-sm text-muted" aria-live="polite">
        {hot ? "The database is over 100% busy. Queues grow without bound and the tail blows up." : "Drag the load up. Watch the database."}
      </p>
    </figure>
  );
}
