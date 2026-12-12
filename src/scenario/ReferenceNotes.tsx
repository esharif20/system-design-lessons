"use client";
// Over a reference drawing (GH-120): what each arrow carries, and why a box is checked by the review
// and not by the run. Short labels where they fit; the whole of it on hover, focus or tap.
import { useEffect, useMemo, useRef, useState } from "react";
import type { DesignGraph } from "@/src/contracts";
import { boxOf, isOutline, type El } from "@/src/whiteboard/outline";
import { TYPE_LABEL } from "./componentMeta";
import { flows, opWords, placeLabels, shortLines } from "./arrowLabels";

export type Explain = { ops?: string[]; review?: Record<string, string> }; // review: box id to the reason
export type BoardView = { scrollX: number; scrollY: number; zoom: number; width: number; height: number };

const CHIP = 20; // the review tag's height, which sits on its box
const TIP = 256;

export function ReferenceNotes({ graph, elements, outlined, explain, view, onShow }: { graph: DesignGraph; elements: readonly El[]; outlined: ReadonlySet<string>; explain: Explain; view: BoardView; onShow: (x: number, y: number) => void }) {
  const [tip, setTip] = useState<{ key: string; held: boolean } | null>(null);
  const name = (id: string) => { const n = graph.nodes.find((x) => x.id === id); return n ? (n.label ?? TYPE_LABEL[n.type]) : id; };
  const z = view.zoom;

  const drawn = useMemo(() => {
    const boxes = new Map(elements.filter(isOutline).map((e) => [(e.customData!.sdmPart as { of: string }).of, boxOf([e])]));
    const arrows = new Map(elements.filter((e) => e.type === "arrow").map((e) => [(e.customData?.sdm as { id?: string } | undefined)?.id, e]));
    const lines = flows(graph, explain.ops).flatMap((f) => {
      const a = arrows.get(f.edgeIds[0]);
      if (!a?.points?.length) return [];
      const [x, y] = [a.x ?? 0, a.y ?? 0];
      const end = a.points[a.points.length - 1];
      return [{ key: f.key, source: f.from, target: f.to, from: [x, y] as [number, number], to: [x + end[0], y + end[1]] as [number, number], flow: f, text: shortLines(f) }];
    });
    return { boxes, lines };
  }, [graph, elements, explain.ops]);
  const review = Object.entries(explain.review ?? {}).filter(([id]) => drawn.boxes.has(id));
  const spots = useMemo(() => {
    const chips = Object.keys(explain.review ?? {}).flatMap((id) => { const b = drawn.boxes.get(id); return b ? [{ x: b.x - 12, y: b.y - 12 - CHIP / z, w: b.w + 24, h: CHIP / z + 12 }] : []; });
    // An outlined box takes its outline's room.
    const boxes = [...drawn.boxes].map(([id, b]) => (outlined.has(id) || explain.review?.[id] ? { x: b.x - 11, y: b.y - 11, w: b.w + 22, h: b.h + 22 } : b));
    return new Map(placeLabels(drawn.lines, [...boxes, ...chips], z).map((s) => [s.key, s]));
  }, [drawn, explain.review, outlined, z]);

  const px = (x: number) => (x + view.scrollX) * z;
  const py = (y: number) => (y + view.scrollY) * z;
  // Nothing here takes the pointer, so every drag, pinch and wheel reaches the board below. What is
  // under the pointer is worked out from where it is: labels first, then arrows, then the boxes.
  const under = (x: number, y: number): string | null => {
    const within = (b: { x: number; y: number; w: number; h: number }, pad: number) => x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad;
    for (const s of spots.values()) if (within({ ...s, x: s.x + view.scrollX * z, y: s.y + view.scrollY * z }, 6)) return s.key;
    for (const l of drawn.lines) {
      const [ax, ay, bx, by] = [px(l.from[0]), py(l.from[1]), px(l.to[0]), py(l.to[1])];
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
      if (Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) < 9) return l.key;
    }
    const hit = review.find(([id]) => { const b = drawn.boxes.get(id)!; return within({ x: px(b.x), y: py(b.y) - CHIP, w: b.w * z, h: b.h * z + CHIP }, 10 * z); });
    return hit ? `review:${hit[0]}` : null;
  };
  const root = useRef<HTMLDivElement>(null);
  const find = useRef(under);
  useEffect(() => { find.current = under; });
  useEffect(() => {
    const host = root.current?.parentElement;
    if (!host) return;
    let down: [number, number] | null = null;
    const at = (e: PointerEvent) => { const r = host.getBoundingClientRect(); return find.current(e.clientX - r.left, e.clientY - r.top); };
    const press = (e: PointerEvent) => { down = [e.clientX, e.clientY]; };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons) return;
      const key = at(e);
      setTip((t) => (t?.held || t?.key === key ? t : key ? { key, held: false } : null));
    };
    // A press that moved was a drag. A tap keeps the note open; a second tap, or one elsewhere, closes it.
    const lift = (e: PointerEvent) => {
      const still = down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6;
      down = null;
      if (!still) return;
      const key = at(e);
      setTip((t) => (key && !(t?.held && t.key === key) ? { key, held: true } : null));
    };
    const leave = () => setTip((t) => (t?.held ? t : null));
    host.addEventListener("pointerdown", press, true);
    host.addEventListener("pointermove", move, true);
    host.addEventListener("pointerup", lift, true);
    host.addEventListener("pointerleave", leave);
    return () => {
      host.removeEventListener("pointerdown", press, true);
      host.removeEventListener("pointermove", move, true);
      host.removeEventListener("pointerup", lift, true);
      host.removeEventListener("pointerleave", leave);
    };
  }, []);
  // For the keyboard. Tabbing to something outside the view brings the board to it.
  const focus = (key: string, x: number, y: number) => ({
    onFocus: () => { if (px(x) < 0 || px(x) > view.width || py(y) < 0 || py(y) > view.height) onShow(x, y); setTip({ key, held: false }); },
    onBlur: () => setTip(null),
  });

  const line = drawn.lines.find((l) => l.key === tip?.key);
  const why = tip?.key.startsWith("review:") ? tip.key.slice(7) : null;
  const at = line
    ? { x: px((line.from[0] + line.to[0]) / 2), y: py((line.from[1] + line.to[1]) / 2) + 22 }
    : why && drawn.boxes.has(why) ? { x: px(drawn.boxes.get(why)!.x + drawn.boxes.get(why)!.w / 2), y: py(drawn.boxes.get(why)!.y + drawn.boxes.get(why)!.h) + 14 } : null;
  const says = (l: (typeof drawn.lines)[number]) => l.flow.ops.map((o) => opWords(o.name) + (o.onMiss ? ", only when the cache misses" : ""));

  return (
    <div ref={root} className="pointer-events-none absolute inset-0 z-10 overflow-clip">
      <svg aria-hidden className="absolute inset-0 size-full">
        {drawn.lines.map((l) => (
          <line key={l.key} data-flow={l.key} x1={px(l.from[0])} y1={py(l.from[1])} x2={px(l.to[0])} y2={py(l.to[1])}
            stroke="var(--accent)" strokeWidth={14} strokeLinecap="round" strokeOpacity={tip?.key === l.key ? 0.18 : 0} />
        ))}
      </svg>
      {drawn.lines.map((l) => {
        const s = spots.get(l.key)!;
        return (
          <button key={l.key} type="button" data-arrow={s.kind} {...focus(l.key, (l.from[0] + l.to[0]) / 2, (l.from[1] + l.to[1]) / 2)} aria-label={`${name(l.source)} to ${name(l.target)}: ${says(l).join("; ") || "every request"}`}
            style={{ left: view.scrollX * z + s.x, top: view.scrollY * z + s.y, width: s.w, height: s.h }}
            className={`absolute grid place-items-center text-center text-[12px] leading-[15px] text-accent ${s.kind === "label" ? "rounded bg-paper/95 font-medium" : "rounded-full border-2 border-accent bg-paper"}`}>
            {s.kind === "label" && <span className="whitespace-nowrap">{l.text.map((t) => <span key={t} className="block">{t}</span>)}</span>}
          </button>
        );
      })}
      {review.map(([id, reason]) => {
        const b = drawn.boxes.get(id)!;
        return (
          <button key={id} type="button" data-review={id} {...focus(`review:${id}`, b.x + b.w / 2, b.y + b.h / 2)} aria-label={`${name(id)}, checked by the review: ${reason}`}
            style={{ left: px(b.x) - 10 * z, top: py(b.y) - 10 * z - CHIP, width: (b.w + 20) * z, height: (b.h + 20) * z + CHIP }}
            className="absolute flex items-start text-[12px] font-medium leading-[18px] text-ink">
            <span className="max-w-full truncate rounded-t bg-paper px-1">{(b.w + 20) * z >= 140 ? "checked by the review" : "review"}</span>
          </button>
        );
      })}
      {tip && at && (
        <div role="tooltip" style={{ left: Math.max(8, Math.min(at.x - TIP / 2, view.width - TIP - 8)), ...(at.y > view.height * 0.65 ? { bottom: view.height - at.y + 44 } : { top: at.y }), width: TIP }}
          className="absolute z-20 rounded-lg border border-grid-major bg-paper p-3 text-sm leading-snug shadow-[0_4px_20px_rgba(20,24,31,0.16)]">
          {line ? (
            <>
              <p className="font-medium">{name(line.source)} to {name(line.target)}</p>
              {line.flow.ops.length ? <ul className="mt-1">{says(line).map((t) => <li key={t}>{t}</li>)}</ul> : <p className="mt-1">Every request</p>}
            </>
          ) : (
            <><p className="font-medium">{name(why!)}: checked by the review, not the run</p><p className="mt-1">{explain.review![why!]}</p></>
          )}
        </div>
      )}
    </div>
  );
}
