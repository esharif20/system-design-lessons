"use client";
// "What I understood" over the board (GH-94 stage 4): chips on recognised boxes and arrows, hatching
// with the reason on what the run leaves out, one-tap fix-it cards beside what they would change, and
// each operation's path. Positioned in scene coordinates like the utilisation badges, so it follows
// the camera. Pure layout: what to say comes from src/whiteboard/read/readBack.ts.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Box } from "./board";
import { placeChips, type ChipIn } from "./chips";
import type { DesignGraph } from "@/src/contracts";
import type { CanvasElement } from "@/src/whiteboard/types";
import { keyOf, readRejected, reject, shown } from "@/src/whiteboard/read/candidates";
import { cardText, pathPreview, readBack as readBoard, type Mark, type PathLine } from "@/src/whiteboard/read/readBack";
import { accept, suggest, type Op, type Suggestion } from "@/src/whiteboard/read/suggest";
import { logUnresolved, unresolvedLabels } from "@/src/whiteboard/read/unresolved";
import { aiSuggestions, sharedLabelReader, withAi, type LabelAnswer } from "@/src/whiteboard/read/ai";

// Long enough that typing a label sends it once, not letter by letter.
const LABEL_WAIT_MS = 1500;

export type Geo = { id: string; x: number; y: number; w: number; h: number; mx: number; my: number; ends?: [number, number, number, number] };
export type FixCard = { key: string; elementId: string; title: string; verb: string; onAccept: () => void; onReject: () => void };
export type ReadBackProps = { marks: readonly Mark[]; cards: readonly FixCard[]; paths: readonly PathLine[]; held?: string };
type View = { scrollX: number; scrollY: number; zoom: number };

// Where every live element sits; arrows also give a midpoint for their chip.
export function geoOf(els: readonly { id: string; type: string; isDeleted?: boolean; x?: number; y?: number; width?: number; height?: number; points?: readonly (readonly number[])[] }[]): Geo[] {
  return els.filter((e) => !e.isDeleted && e.x !== undefined).map((e) => {
    const x0 = e.x!;
    const y0 = e.y!;
    if (e.type === "arrow" && e.points?.length) {
      const xs = e.points.map((p) => x0 + p[0]);
      const ys = e.points.map((p) => y0 + p[1]);
      const mid = e.points[Math.floor(e.points.length / 2)];
      const midPrev = e.points[Math.max(0, Math.floor(e.points.length / 2) - (e.points.length % 2 ? 0 : 1))];
      return { id: e.id, x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), mx: x0 + (mid[0] + midPrev[0]) / 2, my: y0 + (mid[1] + midPrev[1]) / 2, ends: [xs[0], ys[0], xs.at(-1)!, ys.at(-1)!] };
    }
    const w = e.width ?? 0;
    const h = e.height ?? 0;
    return { id: e.id, x: Math.min(x0, x0 + w), y: Math.min(y0, y0 + h), w: Math.abs(w), h: Math.abs(h), mx: x0 + w / 2, my: y0 + h / 2 };
  });
}

const HATCH = "repeating-linear-gradient(135deg, rgba(194,65,12,0.16) 0 6px, transparent 6px 12px)";

// `boxes`: each component's whole drawing, by element. `taken`: what else the labels keep clear of, in
// screen pixels without the pan (the busy badges).
export function ReadBackLayer({ readBack, geo, view, boxes = new Map(), taken = [] }: { readBack: ReadBackProps; geo: readonly Geo[]; view: View; boxes?: ReadonlyMap<string, Box>; taken?: readonly Box[] }) {
  const at = new Map(geo.map((g) => [g.id, g]));
  const px = (x: number) => (x + view.scrollX) * view.zoom;
  const py = (y: number) => (y + view.scrollY) * view.zoom;
  const z = view.zoom;
  const scaled = (b: Box): Box => ({ x: b.x * z, y: b.y * z, w: b.w * z, h: b.h * z });
  const spots = placeChips(
    readBack.marks.flatMap((m): ChipIn[] => {
      const g = at.get(m.elementId);
      if (!g || m.kind === "ignored") return [];
      if (m.kind === "node") return [{ key: m.elementId, text: m.text, box: scaled(boxes.get(m.elementId) ?? g) }];
      const [x0, y0, x1, y1] = g.ends ?? [g.x, g.my, g.x + g.w, g.my];
      return [{ key: m.elementId, text: m.text, line: [x0 * z, y0 * z, x1 * z, y1 * z] }];
    }),
    [...boxes.values()].map(scaled),
    taken,
  );
  return (
    <div data-read-back className="contents">
      {readBack.marks.map((m) => {
        const g = at.get(m.elementId);
        if (!g) return null;
        if (m.kind === "ignored")
          return (
            <div key={`rb-${m.elementId}`} data-ignored={m.elementId} title={m.text} style={{ left: px(g.x) - 4, top: py(g.y) - 4, width: Math.max(16, g.w * view.zoom + 8), height: Math.max(16, g.h * view.zoom + 8), backgroundImage: HATCH }} className="absolute rounded-md border border-dashed border-[#c2410c]">
              <span className="absolute left-0 top-full mt-1 max-w-56 whitespace-normal rounded bg-[#fcefe8] px-1.5 py-0.5 text-[11px] leading-snug text-[#7c2d12]">{m.text}</span>
            </div>
          );
        const node = m.kind === "node";
        const spot = spots.get(m.elementId);
        if (!spot) return null;
        return (
          <span
            key={`rb-${m.elementId}`}
            data-chip={m.elementId}
            title={m.text}
            style={{ left: view.scrollX * z + spot.x, top: view.scrollY * z + spot.y }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium shadow-sm ${node ? "border-accent/40 bg-white text-accent" : "border-neutral-300 bg-white text-neutral-700"}`}
          >
            {spot.text}
          </span>
        );
      })}
      {readBack.cards.map((c) => {
        const g = at.get(c.elementId);
        if (!g) return null;
        return (
          <div key={c.key} role="group" aria-label="Suggestion" style={{ left: px(g.x + g.w) + 10, top: py(g.y) }} className="pointer-events-auto absolute w-56 rounded-lg border border-accent bg-paper p-2.5 text-[13px] leading-snug text-ink shadow-md">
            <p>{c.title}</p>
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={c.onAccept} className="min-h-9 rounded-md bg-accent px-3 text-[13px] font-semibold text-paper">{c.verb}</button>
              <button type="button" onClick={c.onReject} className="min-h-9 rounded-md border border-grid-major px-3 text-[13px] font-medium text-muted hover:text-ink">No</button>
            </div>
          </div>
        );
      })}
      {(readBack.paths.length > 0 || readBack.held) && (
        <section aria-label="How each request travels" className="pointer-events-auto absolute start-4 top-[4.75rem] max-w-[min(26rem,calc(100%-2rem))] rounded-[10px] border border-grid-major bg-paper px-3.5 py-3 text-[0.8125rem] leading-snug shadow-[0_1px_2px_rgba(20,24,31,0.06),0_8px_24px_-12px_rgba(20,24,31,0.2)]">
          <h3 className="mb-1.5 text-sm font-semibold">How each request travels</h3>
          <ul className="grid gap-1">
            {readBack.paths.map((p) => (
              <li key={p.op}>
                <span className="font-medium">{p.op}</span> <span className="text-muted">({p.kind})</span>: {p.path}
                {p.unserved && <span className="text-bad"> — reaches nothing that stores data</span>}
              </li>
            ))}
          </ul>
          {readBack.held && <p className="mt-1.5 text-muted">{readBack.held}</p>}
        </section>
      )}
    </div>
  );
}

const storage = () => (typeof window === "undefined" ? null : window.localStorage);
const rejectedOn = (board: string): Set<string> => {
  const s = storage();
  return s ? readRejected(s, board) : new Set();
};
const targetOf = (s: Suggestion) => (s.kind === "node" || s.kind === "params" ? s.elementId : s.arrowId);

// Everything the read-back needs, from the board's elements. A suggestion is applied only by its
// card's button (accept writes customData.sdm or a binding through `patch`); "No" is remembered for
// this board. In an interview, cards wait until the learner has run.
export function useBoardReadBack<T extends CanvasElement>({ elements, graph, ops, board, labelOf, patch, interview, ran }: {
  elements: readonly T[];
  graph: DesignGraph;
  ops: readonly Op[];
  board: string;
  labelOf: (nodeId: string) => string;
  patch: (elementId: string, fn: (e: T) => T) => void;
  interview?: boolean;
  ran?: boolean;
}) {
  // Read as the state is made, and again while rendering if the board changes. The server has no storage
  // and no drawing either, so there is no card for the two to differ on.
  const [rejected, setRejected] = useState(() => rejectedOn(board));
  const [readFor, setReadFor] = useState(board);
  if (readFor !== board) {
    setReadFor(board);
    setRejected(rejectedOn(board));
  }
  const opsKey = JSON.stringify(ops);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableOps = useMemo(() => ops, [opsKey]);
  const rules = useMemo(() => suggest(elements, { ops: stableOps }), [elements, stableOps]);
  // Labels no rule places go to the label model once each (cached); its answers are cards like the
  // rest. In an interview nothing is sent before the run. A refusal leaves the rules alone.
  const [answers, setAnswers] = useState<ReadonlyMap<string, LabelAnswer>>(new Map());
  useEffect(() => {
    const reader = sharedLabelReader();
    let live = true;
    // Cached answers show at once (after this render); new labels wait for the learner to pause.
    const now = setTimeout(() => live && setAnswers(new Map(reader.answers)), 0);
    const later = interview && !ran ? undefined : setTimeout(() => void reader.read(elements).then((a) => live && setAnswers(new Map(a))), LABEL_WAIT_MS);
    return () => {
      live = false;
      clearTimeout(now);
      clearTimeout(later);
    };
  }, [elements, interview, ran]);
  const suggestions = useMemo(() => withAi(rules, aiSuggestions(elements, answers, rules), rejected), [elements, answers, rules, rejected]);
  const marks = useMemo(() => readBoard(elements, graph, stableOps), [elements, graph, stableOps]);
  const paths = useMemo(() => pathPreview(graph, stableOps, labelOf), [graph, stableOps, labelOf]);
  const visible = shown(suggestions, rejected, { interview, ran });
  const nameOf = useCallback(
    (elementId: string) => {
      const el = elements.find((e) => e.id === elementId);
      const id = (el?.customData?.sdm as { id?: string } | undefined)?.id;
      return id ? labelOf(id) : "that box";
    },
    [elements, labelOf],
  );
  const cards: FixCard[] = visible.map((s) => ({
    key: keyOf(s),
    elementId: targetOf(s),
    ...cardText(s, nameOf),
    onAccept: () => {
      const next = accept(elements, [s]);
      next.forEach((e, i) => {
        if (e !== elements[i]) patch(e.id, () => e);
      });
    },
    onReject: () => {
      const st = storage();
      setRejected(st ? reject(st, board, s) : new Set([...rejected, keyOf(s)]));
    },
  }));
  const held = interview && !ran && suggestions.length ? `${suggestions.length} suggestion${suggestions.length === 1 ? "" : "s"} about your drawing will show after you run.` : undefined;
  const logRun = useCallback(() => {
    const st = storage();
    if (st) logUnresolved(st, unresolvedLabels(elements));
  }, [elements]);
  const props: ReadBackProps = { marks, cards, paths, held };
  return { props, logRun, suggestions };
}
