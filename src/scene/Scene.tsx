"use client";

// One stage: renders a View of a scene into one inline SVG with an HTML label overlay.
// Layers, back to front: floor grid, footprint pulses, links, packets (and held work), entities.
// Packets and the overlay share one GSAP ticker; the camera is the viewBox, tweened with a motion value.
import { gsap } from "gsap";
import { AnimatePresence, animate, motion, motionValue } from "motion/react";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { COMPONENT_TYPES, type ComponentType } from "@/src/contracts/components";
import { ComponentIcon } from "@/src/scenario/componentMeta";
import { format, levelOf } from "./bind";
import { CAMERA_EASE, CAMERA_S, lerpBox, viewBoxOf } from "./camera";
import { nextMeasured } from "./fit";
import {
  blurExplain,
  clickExplain,
  closeExplain,
  ExplainLayer,
  explainHandlers,
  focusExplain,
  liveFacts,
  useActive,
} from "./explain";
import { buildTracks, centre, screenBox, sizeOf } from "./geometry";
import { pathOf, pointAt, project, tile, type Box, type Pt, type Track } from "./iso";
import {
  collectLinkTags,
  describeEntityLabel,
  frameAndPlace,
  LABEL_GAP,
  linkTagBox,
  MAX_FLAG_WIDTH,
  MAX_TAG_WIDTH,
  slotBox,
  type PlacedScene,
  type SlotName,
} from "./labels";
import { projectBox } from "./overlay";
import { burstSize, flowRates, PacketField, visualRate, type Lane } from "./packets";
import { EntityShape, QUEUE_SLOTS } from "./primitives/entity";
import { LinkPath } from "./primitives/link";
import { pawnCount, STACK_MAX } from "./primitives/people";
import { OP_COLOUR, SHARD_COLOUR } from "./tones";
import type { Chip, Entity, Link, Op, PacketTint, View } from "./types";

// Measuring passes per view before label placement stops chasing its own changes.
const MAX_PASSES = 8;

export type SceneProps = {
  entities: Entity[];
  links: Link[];
  view: View;
  focus: string[];
  reduced: boolean;
  paused: boolean;
  replay: number; // bump to restart packets
  maxPackets: number;
  speed?: number; // packet speed multiplier (default 1)
  previousShow?: string[]; // entities new in this step get a floor pulse
  label?: string; // accessible name of the stage
  onMarks?: (marks: { linkId: string; n: number; text: string }[]) => void; // phone link markers (View.markTags)
  chips?: Chip[]; // the step's numbers: a block's card quotes its own
  // For a view whose text changes as it plays: labels are placed once, for this one, and keep their places.
  // It should carry the longest text each block will show. A label with no free spot is left out.
  placeFor?: View;
};

const PACKET_Z = 0.06; // slight lift so directional tokens ride cleanly on the ink wire
const DEFAULT_STAGE = { w: 648, h: 480 };
const CARD_POS_STYLE = { top: 0, bottom: "auto", left: 0, translate: "none", width: "max-content" } as const;
const FLOW_POS_STYLE = { top: 0, left: 0, translate: "none", width: "max-content" } as const;
const MARKER_POS_STYLE = { top: 0, left: 0, translate: "none" } as const;

// Packet tokens: directional capsules/blocks/shards with a highlight and soft wake, toned by op.
function PacketDefs({ prefix }: { prefix: string }) {
  const s = { stroke: "#14181f", strokeWidth: 1.1, vectorEffect: "non-scaling-stroke" as const };
  const trailColours: Record<string, string> = {
    read: OP_COLOUR.read,
    write: OP_COLOUR.write,
    fanout: OP_COLOUR.fanout,
    reply: OP_COLOUR.reply,
    shardA: SHARD_COLOUR.shardA,
    shardB: SHARD_COLOUR.shardB,
  };
  const shape: Record<Op | PacketTint, React.ReactNode> = {
    read: (
      <>
        <path d="M-15 0L-3 -2.2L-3 2.2Z" fill={`url(#${prefix}-trail-read)`} />
        <rect x={-5} y={-2.7} width={10} height={5.4} rx={2.7} fill={OP_COLOUR.read} {...s} />
        <rect x={-2.2} y={-1.5} width={4.8} height={1.2} rx={0.6} fill="#e0f7fa" opacity={0.85} />
      </>
    ),
    write: (
      <>
        <path d="M-14 0L-3 -2.5L-3 2.5Z" fill={`url(#${prefix}-trail-write)`} />
        <rect x={-4.6} y={-3.3} width={9.2} height={6.6} rx={1.6} fill={OP_COLOUR.write} {...s} />
        <rect x={-2.8} y={-2} width={5.6} height={1.4} rx={0.6} fill="#f3e8ff" opacity={0.9} />
        <rect x={-2.8} y={0.5} width={3.6} height={1.1} rx={0.5} fill="#e9d5ff" opacity={0.55} />
      </>
    ),
    fanout: (
      <>
        <path d="M-14 0L-3 -2.4L-3 2.4Z" fill={`url(#${prefix}-trail-fanout)`} />
        <path d="M5.6 0L-0.5 -3.6L-4.8 0L-0.5 3.6Z" fill={OP_COLOUR.fanout} {...s} />
        <path d="M4.2 0L-0.5 -2.2L-2.8 0Z" fill="#fef3c7" opacity={0.85} />
      </>
    ),
    reply: (
      <>
        <path d="M-13 0L-3 -1.9L-3 1.9Z" fill={`url(#${prefix}-trail-reply)`} />
        <rect x={-4.8} y={-2.5} width={9.6} height={5} rx={2.5} fill="#ffffff" stroke="#14181f" strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
        <circle cx={1.8} cy={0} r={1.1} fill="#14181f" />
      </>
    ),
    fail: (
      <>
        <circle r={5.2} fill="#fee2e2" opacity={0.9} />
        <path d="M-3.3 -3.3L3.3 3.3M3.3 -3.3L-3.3 3.3" stroke={OP_COLOUR.fail} strokeWidth={2.2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </>
    ),
    shardA: (
      <>
        <path d="M-15 0L-3 -2.2L-3 2.2Z" fill={`url(#${prefix}-trail-shardA)`} />
        <rect x={-5} y={-2.7} width={10} height={5.4} rx={2.7} fill={SHARD_COLOUR.shardA} {...s} />
        <rect x={-2.2} y={-1.5} width={4.8} height={1.2} rx={0.6} fill="#cffafe" opacity={0.88} />
      </>
    ),
    shardB: (
      <>
        <path d="M-15 0L-3 -2.2L-3 2.2Z" fill={`url(#${prefix}-trail-shardB)`} />
        <rect x={-5} y={-2.7} width={10} height={5.4} rx={2.7} fill={SHARD_COLOUR.shardB} {...s} />
        <rect x={-2.2} y={-1.5} width={4.8} height={1.2} rx={0.6} fill="#ede9fe" opacity={0.88} />
      </>
    ),
  };
  return (
    <defs>
      {Object.entries(trailColours).map(([key, col]) => (
        <linearGradient key={key} id={`${prefix}-trail-${key}`} gradientUnits="userSpaceOnUse" x1={-15} y1={0} x2={-3} y2={0}>
          <stop offset="0%" stopColor={col} stopOpacity={0} />
          <stop offset="100%" stopColor={col} stopOpacity={key === "reply" ? 0.25 : 0.45} />
        </linearGradient>
      ))}
      {(Object.keys(shape) as (Op | PacketTint)[]).map((key) => <g key={key} id={`${prefix}-pkt-${key}`}>{shape[key]}</g>)}
    </defs>
  );
}

function Floor({ box }: { box: { x0: number; y0: number; x1: number; y1: number } }) {
  const lines: React.ReactNode[] = [];
  for (let x = Math.floor(box.x0); x <= box.x1; x++) {
    const [a, b] = [project(x, box.y0), project(x, box.y1)];
    lines.push(<path key={`x${x}`} d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`} stroke={x % 5 === 0 ? "var(--grid-major)" : "var(--grid-fine)"} />);
  }
  for (let y = Math.floor(box.y0); y <= box.y1; y++) {
    const [a, b] = [project(box.x0, y), project(box.x1, y)];
    lines.push(<path key={`y${y}`} d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`} stroke={y % 5 === 0 ? "var(--grid-major)" : "var(--grid-fine)"} />);
  }
  return <g strokeWidth={1} vectorEffect="non-scaling-stroke" style={{ vectorEffect: "non-scaling-stroke" }} aria-hidden>{lines}</g>;
}

function Warn() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" aria-hidden className="scn-warn">
      <path d="M12 3 2 21h20L12 3Z" /><path d="M12 10v5M12 18h.01" />
    </svg>
  );
}

const isComponent = (k: string): k is ComponentType => (COMPONENT_TYPES as readonly string[]).includes(k);

export function Scene({ entities, links, view, focus, reduced, paused, replay, maxPackets, speed = 1, previousShow, label, onMarks, chips, placeFor }: SceneProps) {
  const prefix = useId().replace(/:/g, "");
  const byId = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);
  const shown = useMemo(() => view.show.map((id) => byId.get(id)!).filter(Boolean), [view.show, byId]);
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const packetLayer = useRef<SVGGElement>(null);
  const field = useRef<PacketField | null>(null);
  const labelEls = useRef(new Map<string, HTMLElement>());
  const cardSize = useRef(new Map<string, { w: number; h: number }>());
  const size = useRef(DEFAULT_STAGE);
  const sized = useRef(false);
  const vb = useRef<Box | null>(null);
  const lastCameraKey = useRef<string | null>(null);
  const dirty = useRef(true);
  const [stageSize, setStageSize] = useState(DEFAULT_STAGE);
  const [measured, setMeasured] = useState<Map<string, { w: number; h: number }>>(() => new Map());
  const [chromeObstacles, setChromeObstacles] = useState<Box[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const cameraKey = `${focus.join(",")}|${view.show.join(",")}`;
  const hitEls = useRef(new Map<string, HTMLButtonElement>());

  // ---- hover and explain: the lit block, its links, and what is left to dim ------------------
  const active = useActive(prefix);
  const hot = active && view.show.includes(active.id) ? byId.get(active.id) : undefined;
  const hotId = hot?.explain ? hot.id : null;
  const lit = hotId ? new Set(links.filter((l) => l.from === hotId || l.to === hotId).map((l) => l.id)) : null;
  useEffect(() => () => closeExplain(prefix), [prefix, label]); // a new step starts with nothing open

  // ---- geometry for this view ---------------------------------------------------------------
  const tracks = useMemo(() => buildTracks(byId, links, view.show, view.ghost), [links, byId, view.show, view.ghost]);

  const floorBox = useMemo(() => {
    const xs = entities.flatMap((e) => [e.at[0], e.at[0] + sizeOf(e).w]);
    const ys = entities.flatMap((e) => [e.at[1], e.at[1] + sizeOf(e).d]);
    return { x0: Math.min(...xs) - 6, y0: Math.min(...ys) - 6, x1: Math.max(...xs) + 6, y1: Math.max(...ys) + 6 };
  }, [entities]);

  const placeView = placeFor ?? view;
  const sizes = placeFor ? undefined : measured;
  const { viewBox: target, placed } = useMemo(
    () =>
      frameAndPlace({
        entities,
        links,
        view: placeView,
        focus,
        stage: stageSize,
        reduced,
        measured: sizes,
        blocksFirst: placeFor !== undefined,
        obstacles: chromeObstacles,
        tracks,
      }),
    [entities, links, placeView, placeFor, focus, stageSize, reduced, sizes, chromeObstacles, tracks],
  );

  const placedRef = useRef<PlacedScene>(placed);
  const byIdRef = useRef(byId);
  const tracksRef = useRef(tracks);

  // ---- size & sibling chrome (pane caption, phone "Whole system" button) ----------------------
  const measureChrome = useCallback((el: HTMLDivElement) => {
    const parent = el.parentElement;
    if (!parent) return [] as Box[];
    const stageRect = el.getBoundingClientRect();
    if (stageRect.width <= 0 || stageRect.height <= 0) return [] as Box[];
    const out: Box[] = [];
    for (const node of parent.querySelectorAll<HTMLElement>(":scope > .scn-pane-label, :scope > .scn-whole")) {
      const r = node.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        out.push({ x: r.left - stageRect.left, y: r.top - stageRect.top, w: r.width, h: r.height });
      }
    }
    return out;
  }, []);

  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        sized.current = true;
        size.current = { w: width, h: height };
        setStageSize((prev) => (Math.abs(prev.w - width) > 0.5 || Math.abs(prev.h - height) > 0.5 ? { w: width, h: height } : prev));
        const obs = measureChrome(el);
        setChromeObstacles((prev) => (sameBoxes(prev, obs) ? prev : obs));
      }
      dirty.current = true;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [measureChrome]);

  // Position every label at its chosen slot relative to the current camera viewBox.
  // Reads only refs and the DOM, so one stable function serves every render and the ticker.
  const place = useCallback(() => {
    if (!vb.current) return;
    const { w: W, h: H } = size.current;
    const pl = placedRef.current;
    for (const [id, el] of labelEls.current) {
      const item = pl.labels.get(id);
      if (!item || item.hidden) {
        el.style.visibility = "hidden";
        continue;
      }
      const c = cardSize.current.get(id);
      const cw = c && c.w > 0 ? c.w : item.box.w;
      const ch = c && c.h > 0 ? c.h : item.box.h;
      let box: Box;
      if (item.kind === "flow" && item.linkSpot) {
        const t = tracksRef.current.get(id.slice(5));
        if (!t) { el.style.visibility = "hidden"; continue; }
        box = linkTagBox(vb.current, { w: W, h: H }, t, item.linkSpot, cw, ch);
      } else {
        const e = byIdRef.current.get(id);
        if (!e) { el.style.visibility = "hidden"; continue; }
        const block = projectBox(vb.current, W, H, screenBox(e));
        box = slotBox(block, cw, ch, item.slot as SlotName, LABEL_GAP);
      }
      el.style.visibility = "";
      el.style.transform = `translate(${box.x.toFixed(1)}px, ${box.y.toFixed(1)}px)`;
    }
    // Focus boxes over the blocks: the keyboard's target and the popover's anchor.
    for (const [id, el] of hitEls.current) {
      const e = byIdRef.current.get(id);
      if (!e) continue;
      const b = projectBox(vb.current, W, H, screenBox(e));
      el.style.transform = `translate(${b.x.toFixed(1)}px, ${b.y.toFixed(1)}px)`;
      el.style.width = `${b.w.toFixed(1)}px`;
      el.style.height = `${b.h.toFixed(1)}px`;
    }
  }, []);

  // ---- camera ---------------------------------------------------------------------------------
  useEffect(() => {
    const set = (b: Box) => {
      vb.current = b;
      svg.current?.setAttribute("viewBox", viewBoxOf(b));
      dirty.current = false;
      place();
    };
    const from = vb.current;
    // Snap immediately on initial mount, container resize, font measurement or chrome changes;
    // only tween when the step's visible set or focus changes after the stage has been measured.
    if (!from || !sized.current || lastCameraKey.current === null || lastCameraKey.current === cameraKey) {
      if (sized.current) lastCameraKey.current = cameraKey;
      set(target);
      return;
    }
    lastCameraKey.current = cameraKey;
    if (reduced) {
      // Cut with a 200ms cross-fade instead of travelling. The fade is a DOM attribute, not state:
      // it needs no re-render, and React leaves an attribute it does not render alone.
      const el = wrap.current;
      el?.setAttribute("data-fading", "");
      const t = setTimeout(() => { set(target); el?.removeAttribute("data-fading"); }, 100);
      return () => { clearTimeout(t); el?.removeAttribute("data-fading"); };
    }
    const mv = motionValue(0);
    const unsub = mv.on("change", (t) => set(lerpBox(from, target, t)));
    const anim = animate(mv, 1, {
      duration: CAMERA_S,
      ease: [...CAMERA_EASE] as [number, number, number, number],
      onComplete: () => set(target),
    });
    return () => { anim.stop(); unsub(); };
  }, [target, reduced, place, cameraKey]);

  // ---- packets --------------------------------------------------------------------------------
  const tileCounts = useRef<number[]>([]);
  const queueCounts = useRef<Map<string, number>>(new Map());
  useEffect(() => {
    if (reduced || !packetLayer.current) return;
    const f = new PacketField(packetLayer.current, maxPackets, prefix);
    field.current = f;
    return () => { f.destroy(); field.current = null; };
  }, [reduced, maxPackets, prefix]);

  useEffect(() => {
    const f = field.current;
    if (!f) return;
    tileCounts.current = Array(12).fill(0);
    queueCounts.current = new Map(Object.entries(view.queueFill ?? {}));
    const paintQueue = (qid: string, fill: number) => {
      const qEl = svg.current?.querySelector(`[data-entity="${qid}"]`);
      qEl?.querySelectorAll("[data-qslot]").forEach((s, k) => {
        s.setAttribute("visibility", k >= QUEUE_SLOTS - fill ? "visible" : "hidden");
      });
    };
    const rates = flowRates(view.flows.map((fl) => fl.perSecond), view.flows.map((fl) => fl.fanout));
    const lanes: Lane[] = view.flows.flatMap((flow) => {
      const link = links.find((l) => l.id === flow.link);
      const t = tracks.get(flow.link);
      if (!link || !t || !view.show.includes(link.from) || !view.show.includes(link.to)) return [];
      const burst = flow.fanout ? burstSize(flow.fanout) : 1;
      const to = byId.get(link.to)!;
      // Every packet rides strictly along its drawn track polyline (no invisible off-link detours).
      const laneTracks = [liftTrack(t)];
      let onArrive: Lane["onArrive"];
      if ((to.kind === "followers" || (to.kind === "cache" && to.variant === "timelines")) && (flow.fanout ?? 1) > 1) {
        let rr = 0;
        onArrive = () => {
          const i = rr++ % 12;
          tileCounts.current[i] = tileCounts.current[i] >= STACK_MAX ? 1 : tileCounts.current[i] + 1;
          const tileEl = svg.current?.querySelector(`[data-entity="${to.id}"] [data-tile="${i}"]`);
          tileEl?.querySelectorAll("[data-slab]").forEach((s, k) => s.setAttribute("visibility", k < tileCounts.current[i] ? "visible" : "hidden"));
        };
      } else if (to.kind === "queue" && view.queueFill?.[to.id] !== 0) {
        // A queue set to 0 is one that drains as fast as work arrives: arrivals never stack in it.
        const baseFill = view.queueFill?.[to.id] ?? 3;
        onArrive = () => {
          const cur = queueCounts.current.get(to.id) ?? baseFill;
          const next = cur >= QUEUE_SLOTS ? Math.max(1, baseFill - 1) : cur + 1;
          queueCounts.current.set(to.id, next);
          paintQueue(to.id, next);
        };
      }
      return [{
        op: flow.op,
        link: flow.link,
        ...(flow.tint ? { tint: flow.tint } : {}),
        ...(flow.speed !== undefined ? { speed: flow.speed } : {}),
        eventsPerSecond: rates[view.flows.indexOf(flow)] ?? visualRate(flow.perSecond),
        burst,
        tracks: laneTracks,
        onArrive,
      }];
    });
    f.set(lanes);
  }, [view, links, tracks, byId, replay, reduced, maxPackets]);

  useEffect(() => { field.current?.light(lit); }, [lit, view, replay, reduced, maxPackets]);

  // ---- the ticker: packets and overlay --------------------------------------------------------
  const pausedRef = useRef(paused);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  const speedRef = useRef(speed);
  useEffect(() => { speedRef.current = speed; }, [speed]);
  const visible = useRef(true);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { visible.current = e.isIntersecting; }, { threshold: 0.05 });
    io.observe(wrap.current!);
    const tick = (_time: number, deltaMs: number) => {
      if (!visible.current || document.hidden) return; // paused offscreen or in a hidden tab
      if (!pausedRef.current) field.current?.step((Math.min(deltaMs, 100) / 1000) * speedRef.current);
      if (dirty.current) { dirty.current = false; place(); }
    };
    gsap.ticker.add(tick);
    return () => { gsap.ticker.remove(tick); io.disconnect(); };
  }, [place]); // place is stable: this runs once

  // Sync placement refs and place synchronously so labels never flash at the origin.
  useLayoutEffect(() => {
    placedRef.current = placed;
    byIdRef.current = byId;
    tracksRef.current = tracks;
    if (!vb.current) {
      vb.current = target;
      svg.current?.setAttribute("viewBox", viewBoxOf(target));
    }
    for (const [id, el] of labelEls.current) {
      const child = el.firstElementChild as HTMLElement | null;
      if (child && child.offsetWidth > 0 && child.offsetHeight > 0) {
        cardSize.current.set(id, { w: child.offsetWidth, h: child.offsetHeight });
      }
    }
    place();
  }, [placed, byId, tracks, target, place]);

  // Measuring a card can change the layout, which can change what is measured: a crowded phone stage
  // once flipped between two layouts for ever. Each new view gets a few measuring passes, then the
  // placement keeps what it has; a quiet second later the budget refills, for real resizes.
  const passes = useRef(0);
  const refill = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // A key by content: the parent may hand over equal views and focus lists as new objects each render.
  const viewKey = [view.show.join(","), view.flags.map((f) => `${f.at}:${f.text}`).join(","), Object.values(view.tags).join(","), String(focus), reduced].join("|");
  useLayoutEffect(() => { passes.current = 0; }, [viewKey]);
  useEffect(() => () => clearTimeout(refill.current), []);

  // Observe rendered label cards (and webfont readiness) so placement and framing reflect exact metrics.
  useLayoutEffect(() => {
    let cancelled = false;
    const syncCards = () => {
      if (cancelled) return;
      if (passes.current >= MAX_PASSES) return;
      passes.current += 1;
      clearTimeout(refill.current);
      refill.current = setTimeout(() => { passes.current = 0; }, 1000);
      const next = new Map<string, { w: number; h: number }>();
      const markers: string[] = [];
      for (const [id, el] of labelEls.current) {
        const child = el.firstElementChild as HTMLElement | null;
        if (child && child.offsetWidth > 0 && child.offsetHeight > 0) {
          const s = { w: child.offsetWidth, h: child.offsetHeight };
          cardSize.current.set(id, s);
          // A marker's size says nothing about the tag it stands for; placement measures the tag.
          if (child.dataset.marker) markers.push(id);
          else next.set(id, s);
        }
      }
      if (wrap.current) {
        const obs = measureChrome(wrap.current);
        setChromeObstacles((prev) => (sameBoxes(prev, obs) ? prev : obs));
      }
      if (next.size > 0) {
        setMeasured((prev) => nextMeasured(prev, next, markers));
      }
      dirty.current = true;
    };
    const ro = new ResizeObserver(syncCards);
    for (const el of labelEls.current.values()) {
      const child = el.firstElementChild;
      if (child) ro.observe(child);
    }
    document.fonts?.ready.then(syncCards);
    return () => { cancelled = true; ro.disconnect(); };
  }, [view, focus, reduced, expanded, measureChrome]);

  // ---- held work: squares queued on the incoming links of a node that cannot keep up ----------
  const held = Object.entries(view.held).flatMap(([id, n]) => {
    const inLink = links.find((l) => l.to === id && view.show.includes(l.from) && view.links[l.id] && view.links[l.id] !== "off");
    const t = inLink && tracks.get(inLink.id);
    if (!t || n <= 0) return [];
    return Array.from({ length: n }, (_, k) => ({ key: `${id}-${k}`, at: pointAt(liftTrack(t), t.length - 6 - k * 9) }));
  });

  const pawnsFor = (id: string) => pawnCount(view.flows.filter((f) => links.find((l) => l.id === f.link)?.from === id).reduce((s, f) => s + f.perSecond, 0));
  const added = previousShow ? view.show.filter((id) => !previousShow.includes(id)) : [];
  const linkTags = useMemo(() => collectLinkTags(view, links, reduced), [view, links, reduced]);
  const collapsed = useMemo(() => new Set(placed.unplaced), [placed.unplaced]);
  const marks = useMemo(
    () => linkTags.flatMap((t) => { const n = placed.labels.get(t.id)?.marker; return n ? [{ linkId: t.linkId, n, text: t.text }] : []; }),
    [linkTags, placed.labels],
  );
  const marksKey = marks.map((m) => `${m.n}:${m.linkId}`).join(",");
  useEffect(() => { onMarks?.(marks); }, [marksKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const order = [...shown].sort((a, b) => centre(a)[0] + centre(a)[1] - (centre(b)[0] + centre(b)[1]));

  return (
    <div ref={wrap} className="scn-stage">
      <svg ref={svg} className="scn-svg" viewBox={viewBoxOf(target)} preserveAspectRatio="xMidYMid meet" role="img" aria-label={label}>
        <PacketDefs prefix={prefix} />
        <Floor box={floorBox} />
        <g aria-hidden>
          {added.map((id) => {
            const e = byId.get(id);
            if (!e) return null;
            const s = sizeOf(e);
            return <path key={`new-${id}-${view.show.join()}`} className="scn-pulse" d={pathOf(tile(e.at[0], e.at[1], s.w, s.d, 0.45))} />;
          })}
        </g>
        <g aria-hidden>
          {links.map((l) => {
            const style = view.links[l.id];
            const t = tracks.get(l.id);
            if (!style || !t || !view.show.includes(l.from) || !view.show.includes(l.to)) return null;
            return (
              <g key={l.id} className="scn-dimmable" data-dim={(lit && !lit.has(l.id)) || undefined}>
                <LinkPath track={t} style={style} lit={lit?.has(l.id)} />
              </g>
            );
          })}
        </g>
        <g ref={packetLayer} aria-hidden />
        <g aria-hidden>
          {held.map((h) => <rect className="scn-dimmable" data-dim={(hotId && !h.key.startsWith(`${hotId}-`)) || undefined} key={h.key} x={h.at[0] - 3.5} y={h.at[1] - 3.5} width={7} height={7} fill={OP_COLOUR.read} stroke="#c2410c" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />)}
        </g>
        <g aria-hidden>
          <AnimatePresence initial={false}>
            {order.map((e) => (
              <motion.g
                key={e.id}
                data-entity={e.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.15, ease: "easeOut" } }}
                transition={{ type: "spring", duration: 0.4, bounce: 0 }}
                {...(e.explain && {
                  ...explainHandlers(`${prefix}:${e.id}`),
                  onClick: () => clickExplain(`${prefix}:${e.id}`),
                  "data-explain": `${prefix}:${e.id}`,
                })}
              >
                <g className="scn-dimmable" data-dim={(hotId && hotId !== e.id) || undefined}>
                {hotId === e.id && <path className="scn-lit-ring" d={pathOf(tile(e.at[0], e.at[1], sizeOf(e).w, sizeOf(e).d, 0.4))} />}
                <EntityShape
                  e={e}
                  ghost={view.ghost.includes(e.id)}
                  down={view.down?.includes(e.id)}
                  highlight={view.highlight?.includes(e.id)}
                  pawns={pawnsFor(e.id)}
                  queueFill={view.queueFill?.[e.id]}
                  rows={view.rows?.[e.id]}
                  scan={view.scan?.[e.id]}
                  cells={view.cells?.[e.id]}
                  fleet={view.fleet?.[e.id]}
                  staticFill={reduced}
                />
                </g>
              </motion.g>
            ))}
          </AnimatePresence>
        </g>
      </svg>

      <div className="scn-overlay" data-solid={placeFor ? "" : undefined}>
        {entities.filter((e) => e.explain && view.show.includes(e.id)).map((e) => {
          const key = `${prefix}:${e.id}`;
          return (
            <button
              key={e.id}
              type="button"
              className="scn-hit"
              ref={(el) => { if (el) hitEls.current.set(e.id, el); else hitEls.current.delete(e.id); }}
              data-explain={key}
              aria-label={`About ${e.label}`}
              aria-expanded={hotId === e.id && active!.state.open}
              aria-describedby={hotId === e.id ? `${prefix}-explain` : undefined}
              onFocus={() => focusExplain(key)}
              onBlur={() => blurExplain(key)}
              onClick={(ev) => clickExplain(key, ev.detail === 0)}
            />
          );
        })}
        {shown.filter((e) => !placeFor || !collapsed.has(e.id)).map((e) => {
          const util = view.util[e.id];
          const level = util === undefined ? null : levelOf(util);
          const isCollapsed = collapsed.has(e.id) && expanded !== e.id;
          const parts = describeEntityLabel(e, view);
          const slot = placed.labels.get(e.id)?.slot;
          return (
            <div
              key={e.id}
              ref={(el) => { if (el) labelEls.current.set(e.id, el); else labelEls.current.delete(e.id); }}
              className="scn-label"
              data-dim={(hotId && hotId !== e.id) || undefined}
              data-explain={e.explain ? `${prefix}:${e.id}` : undefined}
              {...(e.explain && explainHandlers(`${prefix}:${e.id}`))}
              data-slot={slot}
              data-collapsed={isCollapsed || undefined}
            >
              {isCollapsed ? (
                <button type="button" className="scn-label-chip" style={CARD_POS_STYLE} aria-label={`Show label: ${e.label}`} onClick={() => { setExpanded(e.id); if (e.explain) clickExplain(`${prefix}:${e.id}`); }}>
                  {isComponent(e.kind) ? <ComponentIcon type={e.kind} size={14} /> : <span className="scn-dot" />}
                  {level === "bad" && <Warn />}
                </button>
              ) : (
                <div className="scn-label-card" style={CARD_POS_STYLE} onClick={() => { if (expanded === e.id) setExpanded(null); if (e.explain) clickExplain(`${prefix}:${e.id}`); }}>
                  {parts.flags.length === 1 && util !== undefined && !parts.flags[0].wrap && parts.flags[0].text.length <= 20 ? (
                    <span className="scn-pill num" data-level={level}>
                      {level === "bad" && <Warn />}
                      {format(util, "pct")}
                      <span className="sr-only"> busy</span>
                      {" · "}
                      {parts.flags[0].text}
                    </span>
                  ) : (
                    <>
                      {parts.flags.map((f, i) => (
                        <span
                          key={i}
                          className="scn-flag"
                          data-level={f.level}
                          style={f.wrap ? { whiteSpace: "normal", maxWidth: MAX_FLAG_WIDTH, textAlign: "center" } : undefined}
                        >
                          <Warn />{f.text}
                        </span>
                      ))}
                      {util !== undefined && (
                        <span className="scn-pill num" data-level={level}>
                          <span className="scn-pill-bar" aria-hidden><span style={{ transform: `scaleX(${Math.min(1, util)})` }} /></span>
                          {level === "bad" && <Warn />}
                          {format(util, "pct")}
                          <span className="sr-only"> busy</span>
                        </span>
                      )}
                    </>
                  )}
                  <span
                    className="scn-name"
                    style={parts.stacked ? { flexDirection: "column", alignItems: "center", gap: 1, whiteSpace: "normal", textAlign: "center", maxWidth: MAX_TAG_WIDTH } : undefined}
                  >
                    {parts.stacked ? (
                      <>
                        <span style={{ whiteSpace: "nowrap" }}>
                          {parts.primary}
                          {parts.instancesTag && <span className="scn-tag num" style={{ marginLeft: 6 }}>{parts.instancesTag}</span>}
                        </span>
                        {parts.isGhost ? <em>to be designed</em> : parts.secondary && <span className="scn-tag num">{parts.secondary}</span>}
                      </>
                    ) : (
                      <>
                        {parts.isGhost ? <>{parts.primary} <em>to be designed</em></> : parts.primary}
                        {parts.instancesTag && <span className="scn-tag num">{parts.instancesTag}</span>}
                        {parts.secondary && !parts.isGhost && <span className="scn-tag num">{parts.secondary}</span>}
                      </>
                    )}
                  </span>
                </div>
              )}
            </div>
          );
        })}
        {linkTags.map((tag) => {
          const n = placed.labels.get(tag.id)?.marker;
          if (n) {
            return (
              <div key={tag.id} ref={(el) => { if (el) labelEls.current.set(tag.id, el); else labelEls.current.delete(tag.id); }} className="scn-label scn-flowtag" data-slot="link" data-dim={(lit && !lit.has(tag.linkId)) || undefined}>
                <span className="num scn-marker" data-marker={n} style={MARKER_POS_STYLE} aria-label={`${n}: ${tag.text}`}>{n}</span>
              </div>
            );
          }
          return (
            <div key={tag.id} ref={(el) => { if (el) labelEls.current.set(tag.id, el); else labelEls.current.delete(tag.id); }} className="scn-label scn-flowtag" data-slot="link" data-collapsed={collapsed.has(tag.id) || undefined} data-dim={(lit && !lit.has(tag.linkId)) || undefined}>
              <span className="num" data-op={tag.op} style={FLOW_POS_STYLE}>
                {tag.text}
              </span>
            </div>
          );
        })}
      </div>
      <ExplainLayer
        {...(hot?.explain && active
          ? {
              id: `${prefix}-explain`,
              explainKey: active.state.key,
              explain: hot.explain,
              facts: liveFacts(hot, view, chips),
              open: active.state.open,
              fade: reduced || active.state.byKey,
              anchor: () => hitEls.current.get(hot.id) ?? null,
              stage: () => wrap.current,
            }
          : { id: null })}
      />
    </div>
  );
}

function sameBoxes(a: Box[], b: Box[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((x, i) => Math.abs(x.x - b[i].x) < 1 && Math.abs(x.y - b[i].y) < 1 && Math.abs(x.w - b[i].w) < 1 && Math.abs(x.h - b[i].h) < 1);
}

// Packets ride just above the floor so they sit on the line, not under it.
function liftTrack(t: Track): Track {
  const pts = t.pts.map(([x, y]) => [x, y - PACKET_Z * 28] as Pt);
  return { pts, cum: t.cum, length: t.length };
}
