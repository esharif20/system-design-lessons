"use client";
// GH-121: drawing the arrow a step asks for. The two boxes are ringed, a large handle on the first
// shows where to drag from, and a press on one box and then another makes the arrow too.
import { useRef, useState } from "react";
import type { OverlayBox } from "./WhiteboardBoxes";

export type Connecting = { from: string; to: string; nameOf: (id: string) => string; onConnect: (from: string, to: string) => void };
type Point = { x: number; y: number };
const MOVED = 6; // px: less is a click, more is a drag

type Onward = (e: Pick<React.PointerEvent, "pointerId" | "pointerType">, from: Point) => void;

// One thing to press: a press that moves is a drag, handed to the board; one that does not is a pick.
function usePress(onPick: () => void, onDrag: Onward, edge?: Point) {
  const press = useRef<{ x: number; y: number; from: Point; dragged: boolean } | null>(null);
  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      const board = e.currentTarget.offsetParent?.getBoundingClientRect();
      press.current = { x: e.clientX, y: e.clientY, from: edge ?? { x: e.clientX - (board?.left ?? 0), y: e.clientY - (board?.top ?? 0) }, dragged: false };
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const p = press.current;
      if (!p || p.dragged || !(e.buttons & 1) || Math.hypot(e.clientX - p.x, e.clientY - p.y) < MOVED) return;
      p.dragged = true;
      onDrag(e, p.from);
    },
    onClick: () => {
      const dragged = press.current?.dragged;
      press.current = null;
      if (!dragged) onPick();
    },
  };
}

function BoxPress({ id, name, armed, waiting, style, onPick, onDrag }: { id: string; name: string; armed: boolean; waiting: boolean; style: React.CSSProperties; onPick: () => void; onDrag: Onward }) {
  return (
    <button
      type="button"
      data-connect={id}
      aria-pressed={armed}
      aria-label={armed ? `${name}, where the arrow starts` : waiting ? `End the arrow at ${name}` : `Start an arrow at ${name}`}
      {...usePress(onPick, onDrag)}
      style={style}
      className={`pointer-events-auto absolute cursor-crosshair touch-none rounded-lg focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-accent ${armed ? "bg-accent/15 outline-3 outline-offset-2 outline-accent" : "hover:bg-accent/5"}`}
    />
  );
}

function Handle({ grip, still, onPick, onDrag }: { grip: Point & { turn: number }; still: boolean; onPick: () => void; onDrag: Onward }) {
  return (
    <span data-connect-handle aria-hidden {...usePress(onPick, onDrag, grip)} style={{ left: grip.x, top: grip.y }} className="pointer-events-auto absolute grid size-11 -translate-x-1/2 -translate-y-1/2 cursor-crosshair touch-none place-items-center">
      {!still && <span className="absolute size-7 animate-ping rounded-full bg-accent/40" />}
      <span className="relative grid size-7 place-items-center rounded-full border-2 border-paper bg-accent text-paper shadow-md">
        <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ rotate: `${grip.turn}deg` }}><path d="M3 10h14M11 4l6 6-6 6" /></svg>
      </span>
    </span>
  );
}

export function ConnectLayer({ connect, boxes, view, missed, reducedMotion, onDrag }: {
  connect: Connecting;
  boxes: readonly OverlayBox[];
  view: { scrollX: number; scrollY: number; zoom: number };
  missed: number; // goes up with each press on empty board
  reducedMotion: boolean;
  onDrag: Onward; // from: px from the board's corner
}) {
  const pair = `${connect.from}>${connect.to}`;
  const [at, setAt] = useState<{ pair: string; missed: number; armed: boolean; lost: boolean }>({ pair, missed, armed: false, lost: false });
  // A new arrow to draw starts afresh, and a press that hit nothing is answered.
  if (at.pair !== pair) setAt({ pair, missed, armed: false, lost: false });
  else if (at.missed !== missed) setAt({ ...at, missed, armed: false, lost: true });
  const { armed, lost } = at;
  const set = (a: boolean, l = false) => setAt({ pair, missed, armed: a, lost: l });

  const rect = (b: OverlayBox) => ({ left: (b.group.x + view.scrollX) * view.zoom, top: (b.group.y + view.scrollY) * view.zoom, width: b.group.w * view.zoom, height: b.group.h * view.zoom });
  const pick = (id: string) => {
    if (!armed) set(id === connect.from, id !== connect.from);
    else {
      if (id !== connect.from) connect.onConnect(connect.from, id);
      set(false);
    }
  };
  const drag: Onward = (e, from) => {
    set(false);
    onDrag(e, from);
  };

  const [a, b] = [boxes.find((x) => x.sdmId === connect.from), boxes.find((x) => x.sdmId === connect.to)];
  const says = armed && b ? { on: rect(b), from: a && rect(a), text: `Now press ${connect.nameOf(connect.to)}` } : lost && a ? { on: rect(a), from: b && rect(b), text: `Start here, at ${connect.nameOf(connect.from)}` } : null;
  // On the side of the box that the arrow does not come in by.
  const under = !!says?.from && says.from.top + says.from.height <= says.on.top;
  return (
    <>
      {boxes.map((box) => (
        <BoxPress key={box.key} id={box.sdmId} name={connect.nameOf(box.sdmId)} armed={armed && box.sdmId === connect.from} waiting={armed} style={rect(box)} onPick={() => pick(box.sdmId)} onDrag={drag} />
      ))}
      {a && b && !armed && <Handle grip={edgeToward(rect(a), rect(b))} still={reducedMotion} onPick={() => pick(connect.from)} onDrag={drag} />}
      <span role="status">
        {says && <span data-connect-note style={{ left: says.on.left + says.on.width / 2, top: under ? says.on.top + says.on.height + 12 : says.on.top - 12 }} className={`absolute -translate-x-1/2 ${under ? "" : "-translate-y-full"} whitespace-nowrap rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-paper shadow-sm`}>{says.text}</span>}
      </span>
    </>
  );
}

type Box = { left: number; top: number; width: number; height: number };
// Where the line between two boxes' middles leaves the first, and which way it points.
export function edgeToward(a: Box, b: Box): Point & { turn: number } {
  const [x, y] = [a.left + a.width / 2, a.top + a.height / 2];
  const [dx, dy] = [b.left + b.width / 2 - x, b.top + b.height / 2 - y];
  const t = Math.min(dx ? a.width / 2 / Math.abs(dx) : Infinity, dy ? a.height / 2 / Math.abs(dy) : Infinity, 1);
  return { x: x + dx * t, y: y + dy * t, turn: (Math.atan2(dy, dx) * 180) / Math.PI };
}
