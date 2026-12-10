"use client";

// A flat chart for the response-time steps: one bar per request (optionally sliding into sorted
// order) or a histogram of a simulator run, with percentile markers and dashed targets. Sized to its
// box in CSS pixels, so text never scales with the stage.
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { Box } from "../iso";
import { measureTextWidth } from "../labels";
import { boxesOverlap } from "../overlay";
import type { Chart } from "../types";
import { INK, OP_COLOUR } from "../tones";

const PAD = { top: 34, right: 18, bottom: 44, left: 52 };
const ROW = 20; // histogram marker labels: one row each with clear vertical gap so close percentiles never overprint
const MARK_H = 16; // height of a 12px mono chart marker label including stroke halo
const MARK_GAP = 6; // minimum px gap between chart labels and bars or sibling labels

// Round tick steps: 1, 2 or 5 times a power of ten, the one giving closest to five ticks.
export function ticks(max: number, count = 5): number[] {
  if (!(max > 0)) return [0];
  const raw = max / count, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * p).reduce((a, b) => (Math.abs(max / b - count) < Math.abs(max / a - count) ? b : a));
  const out: number[] = [];
  for (let v = 0; v <= max + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

// Bars: the x slot of each request; sorted charts place each bar at its rank.
export function slots(values: number[], sorted: boolean): number[] {
  if (!sorted) return values.map((_, k) => k);
  const order = values.map((v, k) => ({ v, k })).sort((a, b) => a.v - b.v || a.k - b.k);
  const rank = new Array<number>(values.length);
  order.forEach(({ k }, r) => (rank[k] = r));
  return rank;
}

const ms = (v: number) => `${Math.round(v).toLocaleString("en-GB")} ms`;

export type PlacedChartMark = {
  label: string;
  text: string;
  value: number;
  dashed: boolean;
  linePos: number; // y for bars, x for histogram
  box: Box;
  leader?: { x1: number; y1: number; x2: number; y2: number };
};

export type ChartLayout = {
  kind: Chart["kind"];
  top0: number;
  iw: number;
  ih: number;
  bars: Box[];
  marks: PlacedChartMark[];
  overflow?: { text: string; box: Box };
};

// Pure geometry + collision-free label placement for both bar charts and histograms.
// Shared by ChartView and labels.test.ts so tests verify exact rendered boxes.
export function layoutChart(chart: Chart, w: number, h: number): ChartLayout {
  const lines = [
    ...chart.markers.map((m) => ({ ...m, dashed: false })),
    ...chart.limits.map((m) => ({ ...m, dashed: true })),
  ];
  const top0 = chart.kind === "histogram" ? PAD.top + ROW * Math.max(0, lines.length - 1) : PAD.top;
  const iw = Math.max(0, w - PAD.left - PAD.right);
  const ih = Math.max(0, h - top0 - PAD.bottom);
  if (iw <= 0 || ih <= 0) return { kind: chart.kind, top0, iw, ih, bars: [], marks: [] };

  if (chart.kind === "bars") {
    const top = Math.max(...chart.values, ...lines.map((l) => l.value)) * 1.05;
    const y = (v: number) => PAD.top + ih - (v / top) * ih;
    const bw = iw / chart.values.length;
    const xs = slots(chart.values, chart.sorted);
    const bars: Box[] = chart.values.map((v, k) => ({
      x: PAD.left + xs[k] * bw + bw * 0.12,
      y: y(v),
      w: Math.max(1, bw * 0.76),
      h: Math.max(1, PAD.top + ih - y(v)),
    }));

    // Order lowest value (largest y) to highest so close markers stack cleanly upward into open sky.
    const sortedLines = [...lines].sort((a, b) => a.value - b.value);
    const lineYs = sortedLines.map((l) => y(l.value));
    const placedBoxes: Box[] = [];
    const marks: PlacedChartMark[] = [];

    for (let i = 0; i < sortedLines.length; i++) {
      const l = sortedLines[i];
      const ly = lineYs[i];
      const text = `${l.label} · ${ms(l.value)}`;
      const tw = measureTextWidth(text, 12, true, true) + 6;
      const th = MARK_H;
      const otherLineYs = lineYs.filter((_, idx) => idx !== i);

      const hitsOtherLine = (box: Box) => otherLineYs.some((oy) => oy >= box.y - 2 && oy <= box.y + box.h + 2);
      const valid = (box: Box) =>
        box.x >= PAD.left + 2 &&
        box.x + box.w <= PAD.left + iw - 2 &&
        box.y >= 4 &&
        box.y + box.h <= PAD.top + ih - 2 &&
        !bars.some((b) => boxesOverlap(box, b, 3)) &&
        !placedBoxes.some((p) => boxesOverlap(box, p, MARK_GAP)) &&
        !hitsOtherLine(box);

      // Try directly above this line first, scanning left to right; if blocked by bars or a close
      // neighbour line, step upward into clear sky and connect with a short vertical leader.
      let chosen: Box | null = null;
      const xSteps: number[] = [];
      for (let x = PAD.left + 6; x <= PAD.left + iw - tw - 4; x += 14) xSteps.push(x);
      if (xSteps.length === 0) xSteps.push(PAD.left + 4);

      const yOffsets = [0];
      for (let step = 10; step <= ih; step += 8) yOffsets.push(step);

      outer: for (const dy of yOffsets) {
        const by = ly - th - 4 - dy;
        if (by < 4) break;
        for (const bx of xSteps) {
          const cand: Box = { x: bx, y: by, w: tw, h: th };
          if (valid(cand)) { chosen = cand; break outer; }
        }
      }

      const box = chosen ?? { x: PAD.left + 6, y: Math.max(4, ly - th - 4), w: tw, h: th };
      placedBoxes.push(box);
      const lifted = ly - (box.y + box.h) > 8;
      marks.push({
        label: l.label,
        text,
        value: l.value,
        dashed: l.dashed,
        linePos: ly,
        box,
        ...(lifted ? { leader: { x1: box.x + 8, y1: box.y + box.h + 2, x2: box.x + 8, y2: ly } } : {}),
      });
    }

    return { kind: "bars", top0, iw, ih, bars, marks };
  }

  // Histogram: marker labels sit in dedicated rows above top0, never over any bar.
  const edges = chart.edges;
  const right = Math.min(
    edges.at(-1) ?? 1,
    Math.max(...lines.map((l) => l.value * 1.35), edges[Math.min(edges.length - 1, 4)] ?? 1),
  );
  const beyond = chart.values.reduce((n, c, k) => n + (edges[k] >= right ? c : 0), 0);
  const x = (v: number) => PAD.left + (v / right) * iw;
  const peak = Math.max(...chart.values, 1);
  const y = (c: number) => top0 + ih - (c / peak) * ih;

  const bars: Box[] = [];
  chart.values.forEach((c, k) => {
    if (edges[k] < right && c > 0) {
      bars.push({
        x: x(edges[k]) + 0.5,
        y: y(c),
        w: Math.max(1, x(Math.min(right, edges[k + 1])) - x(edges[k]) - 1),
        h: Math.max(1, top0 + ih - y(c)),
      });
    }
  });

  // Place histogram markers on dedicated rows above top0. Try both top-to-bottom row orders
  // (leftmost-top and rightmost-top) and per-marker horizontal anchors (right, left, clamped-above)
  // so no marker label ever crosses a sibling marker's vertical line at any chart width.
  const placeHistOrder = (rowFor: (k: number) => number) => {
    const xs = lines.map((l) => x(l.value));
    const placed: PlacedChartMark[] = [];
    let crossings = 0;

    lines.forEach((l, k) => {
      const lx = xs[k];
      const text = `${l.label} ${ms(l.value)}`;
      const tw = measureTextWidth(text, 12, true, true) + 6;
      const row = rowFor(k);
      const rowY = top0 - 20 - (lines.length - 1 - row) * ROW;

      // Vertical lines belonging to markers on the same or higher row pass through rowY.
      const blockingXs = xs.filter((_, j) => j !== k && rowFor(j) <= row);
      const hitsLine = (bx: number) => blockingXs.some((ox) => ox >= bx - 3 && ox <= bx + tw + 3);
      const inBounds = (bx: number) => bx >= PAD.left + 2 && bx + tw <= PAD.left + iw + 1;

      const cands = [
        lx + 4, // preferred: to the right of the line
        lx - 4 - tw, // to the left of the line
        Math.max(PAD.left + 2, Math.min(PAD.left + iw - tw, lx - tw / 2)), // centred/clamped above its own line
      ];
      let bestX = cands[2];
      let bestCost = Infinity;
      for (let ci = 0; ci < cands.length; ci++) {
        const bx = cands[ci];
        const cost = (inBounds(bx) ? 0 : 100) + (hitsLine(bx) ? 20 : 0) + ci;
        if (cost < bestCost) {
          bestCost = cost;
          bestX = bx;
        }
      }
      if (hitsLine(bestX)) crossings++;
      placed.push({
        label: l.label,
        text,
        value: l.value,
        dashed: l.dashed,
        linePos: lx,
        box: { x: bestX, y: rowY, w: tw, h: MARK_H },
      });
    });
    return { marks: placed, crossings };
  };

  const asc = placeHistOrder((k) => k);
  const desc = placeHistOrder((k) => lines.length - 1 - k);
  const marks = desc.crossings < asc.crossings ? desc.marks : asc.marks;

  let overflow: { text: string; box: Box } | undefined;
  if (beyond > 0) {
    const text = `${beyond} slower →`;
    const tw = measureTextWidth(text, 12, true, true) + 6;
    const bx = PAD.left + iw - tw;
    const taken = [...bars, ...marks.map((m) => m.box)];
    let by = top0 + ih - 32;
    while (by > top0 + 4 && taken.some((o) => boxesOverlap({ x: bx, y: by, w: tw, h: MARK_H }, o, MARK_GAP))) {
      by -= 10;
    }
    overflow = { text, box: { x: bx, y: Math.max(top0 + 4, by), w: tw, h: MARK_H } };
  }

  return { kind: "histogram", top0, iw, ih, bars, marks, overflow };
}

export function ChartView({ chart, reduced, label }: { chart: Chart; reduced: boolean; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { w, h } = size;
  const layout = layoutChart(chart, w, h);
  const { top0, iw, ih } = layout;
  const t = { duration: reduced ? 0 : 0.8, ease: [0.77, 0, 0.175, 1] as [number, number, number, number] };
  const lines = [...chart.markers.map((m) => ({ ...m, dashed: false })), ...chart.limits.map((m) => ({ ...m, dashed: true }))];

  let body: React.ReactNode = null;
  if (iw > 0 && ih > 0 && chart.kind === "bars") {
    const top = Math.max(...chart.values, ...lines.map((l) => l.value)) * 1.05;
    const y = (v: number) => PAD.top + ih - (v / top) * ih;
    const bw = iw / chart.values.length, xs = slots(chart.values, chart.sorted);
    body = (
      <>
        {ticks(top).map((v) => (
          <g key={v}>
            <line x1={PAD.left} x2={PAD.left + iw} y1={y(v)} y2={y(v)} stroke="var(--grid-major)" />
            <text x={PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="scn-chart-tick">{v.toLocaleString("en-GB")}</text>
          </g>
        ))}
        {chart.values.map((v, k) => {
          const thresh = chart.highlightAbove ?? chart.markers.find((m) => /p9/.test(m.label))?.value ?? Infinity;
          return (
            <motion.rect key={k} initial={false} animate={{ x: PAD.left + xs[k] * bw + bw * 0.12 }} transition={t}
              y={y(v)} width={Math.max(1, bw * 0.76)} height={Math.max(1, PAD.top + ih - y(v))} rx={Math.min(2, bw * 0.2)}
              fill={v > thresh ? OP_COLOUR.fail : OP_COLOUR.read} opacity={0.85} />
          );
        })}
        {chart.sorted && chart.values.length >= 20 && [0.5, 0.95].map((pct) => {
          const rankIdx = Math.min(chart.values.length - 1, Math.floor(chart.values.length * pct));
          const rx = PAD.left + (rankIdx + 0.5) * bw;
          return (
            <g key={pct} opacity={0.65}>
              <line x1={rx} x2={rx} y1={PAD.top + ih} y2={PAD.top + ih + 5} stroke={INK} strokeWidth={1} />
              <text x={rx} y={PAD.top + ih + 14} textAnchor="middle" className="scn-chart-tick" style={{ fontSize: 10 }}>{`${Math.round(pct * 100)}th`}</text>
            </g>
          );
        })}
        {layout.marks.map((m, k) => (
          <motion.g key={m.label} initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduced ? 0 : 0.6 + k * 0.15 }}>
            <line x1={PAD.left} x2={PAD.left + iw} y1={m.linePos} y2={m.linePos} stroke={m.dashed ? "var(--gold)" : INK} strokeWidth={1.5} strokeDasharray={m.dashed ? "6 4" : undefined} />
            {m.leader && (
              <line x1={m.leader.x1} y1={m.leader.y1} x2={m.leader.x2} y2={m.leader.y2} stroke={m.dashed ? "var(--gold)" : INK} strokeWidth={1} strokeDasharray="2 2" />
            )}
            <text x={m.box.x + 2} y={m.box.y + m.box.h - 3} className="scn-chart-mark" data-dashed={m.dashed || undefined}>{m.text}</text>
          </motion.g>
        ))}
        <text x={14} y={PAD.top + ih / 2} transform={`rotate(-90 14 ${PAD.top + ih / 2})`} textAnchor="middle" className="scn-chart-axis">{chart.axis}</text>
        <text x={PAD.left + iw / 2} y={h - 12} textAnchor="middle" className="scn-chart-axis">{chart.sorted ? "requests, fastest to slowest" : "requests, in arrival order"}</text>
      </>
    );
  } else if (iw > 0 && ih > 0) {
    // The axis ends a little past the furthest marker; the few slower requests are counted in a note,
    // so one open-ended overflow bin cannot squash the rest of the chart.
    const edges = chart.edges, right = Math.min(edges.at(-1) ?? 1, Math.max(...lines.map((l) => l.value * 1.35), edges[Math.min(edges.length - 1, 4)] ?? 1));
    const x = (v: number) => PAD.left + (v / right) * iw;
    const peak = Math.max(...chart.values, 1);
    const y = (c: number) => top0 + ih - (c / peak) * ih;
    body = (
      <>
        <line x1={PAD.left} x2={PAD.left + iw} y1={top0 + ih} y2={top0 + ih} stroke={INK} />
        {ticks(right).map((v) => (
          <text key={v} x={x(v)} y={top0 + ih + 18} textAnchor="middle" className="scn-chart-tick">{v.toLocaleString("en-GB")}</text>
        ))}
        {chart.values.map((c, k) => {
          if (edges[k] >= right) return null;
          const tailThresh = chart.highlightAbove ?? chart.markers.find((m) => /p99/.test(m.label))?.value ?? Infinity;
          const binMid = (edges[k] + (edges[k + 1] ?? edges[k])) / 2;
          return (
            <motion.rect key={k} x={x(edges[k]) + 0.5} width={Math.max(1, x(Math.min(right, edges[k + 1])) - x(edges[k]) - 1)}
              initial={reduced ? false : { y: top0 + ih, height: 0 }} animate={{ y: y(c), height: top0 + ih - y(c) }}
              transition={{ ...t, delay: reduced ? 0 : k * 0.012 }} fill={binMid >= tailThresh ? OP_COLOUR.fail : OP_COLOUR.read} opacity={0.85} />
          );
        })}
        {layout.marks.map((m, k) => (
          <motion.g key={m.label} initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: reduced ? 0 : 0.7 + k * 0.15 }}>
            <line
              x1={m.linePos}
              x2={m.linePos}
              y1={m.linePos >= m.box.x - 2 && m.linePos <= m.box.x + m.box.w + 2 ? m.box.y + m.box.h + 1 : m.box.y + m.box.h - 2}
              y2={top0 + ih}
              stroke={m.dashed ? "var(--gold)" : INK}
              strokeWidth={1.5}
              strokeDasharray={m.dashed ? "6 4" : undefined}
            />
            <text x={m.box.x + 2} y={m.box.y + m.box.h - 3} className="scn-chart-mark" data-dashed={m.dashed || undefined}>{m.text}</text>
          </motion.g>
        ))}
        {layout.overflow && (
          <g>
            <rect
              data-backing="true"
              x={layout.overflow.box.x - 2}
              y={layout.overflow.box.y}
              width={layout.overflow.box.w + 4}
              height={layout.overflow.box.h}
              rx={3}
              fill="var(--surface, #ffffff)"
              fillOpacity={0.92}
            />
            <text x={layout.overflow.box.x + 2} y={layout.overflow.box.y + layout.overflow.box.h - 3} className="scn-chart-mark">{layout.overflow.text}</text>
          </g>
        )}
        <text x={PAD.left + iw / 2} y={h - 8} textAnchor="middle" className="scn-chart-axis">{chart.axis}</text>
      </>
    );
  }

  return (
    <div ref={box} className="scn-chart">
      <svg width={w} height={h} role="img" aria-label={`${label}. ${lines.map((l) => `${l.label} ${ms(l.value)}`).join(", ")}`}>{body}</svg>
    </div>
  );
}
