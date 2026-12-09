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
import { CAMERA_EASE, CAMERA_S, fit, lerpBox, toScreen, viewBoxOf } from "./camera";
import { centre, screenBox, sizeOf, topAnchor, trim } from "./geometry";
import { pathOf, pointAt, project, route, tile, track, union, type Box, type Pt, type Track } from "./iso";
import { collide } from "./overlay";
import { burstSize, PacketField, visualRate, type Lane } from "./packets";
import { EntityShape } from "./primitives/entity";
import { LinkPath } from "./primitives/link";
import { pawnCount, STACK_MAX, tileCentre } from "./primitives/people";
import { OP_COLOUR } from "./tones";
import type { Entity, Link, Op, View } from "./types";

export type SceneProps = {
  entities: Entity[];
  links: Link[];
  view: View;
  focus: string[];
  reduced: boolean;
  paused: boolean;
  replay: number; // bump to restart packets
  maxPackets: number;
  previousShow?: string[]; // entities new in this step get a floor pulse
  label?: string; // accessible name of the stage
};

const PACKET_Z = 0.12;
// Where a link's tag may sit, as a fraction of the link's length. Off-centre first: the far end is
// where the target's label sits.
// Each spot may also sit just below or above the line (dy, CSS pixels) when the line itself is crowded.
const TAG_SPOTS = [0, 24, -24].flatMap((dy) => [0.4, 0.25, 0.6, 0.15, 0.75].map((t) => ({ t, dy })));

// Packet shapes: the op is carried by shape as well as colour.
function PacketDefs({ prefix }: { prefix: string }) {
  const s = { stroke: "#14181f", strokeWidth: 1, vectorEffect: "non-scaling-stroke" as const };
  const shape: Record<Op, React.ReactNode> = {
    read: <circle r={4} fill={OP_COLOUR.read} {...s} />,
    write: <rect x={-4} y={-4} width={8} height={8} fill={OP_COLOUR.write} {...s} />,
    fanout: <path d="M0 -5L5 0L0 5L-5 0Z" fill={OP_COLOUR.fanout} {...s} />,
    reply: <circle r={3.5} fill="#fff" stroke="#14181f" strokeWidth={2} vectorEffect="non-scaling-stroke" />,
    fail: <path d="M-4 -4L4 4M4 -4L-4 4" stroke={OP_COLOUR.fail} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />,
  };
  return <defs>{(Object.keys(shape) as Op[]).map((op) => <g key={op} id={`${prefix}-pkt-${op}`}>{shape[op]}</g>)}</defs>;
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

export function Scene({ entities, links, view, focus, reduced, paused, replay, maxPackets, previousShow, label }: SceneProps) {
  const prefix = useId().replace(/:/g, "");
  const byId = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities]);
  const shown = useMemo(() => view.show.map((id) => byId.get(id)!).filter(Boolean), [view.show, byId]);
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const packetLayer = useRef<SVGGElement>(null);
  const field = useRef<PacketField | null>(null);
  const labelEls = useRef(new Map<string, HTMLElement>());
  const anchors = useRef(new Map<string, Pt>()); // scene-unit anchor of each overlay element
  const tagAt = useRef(new Map<string, { t: number; dy: number }>()); // link tags moved off their first spot
  const size = useRef({ w: 0, h: 0 });
  const vb = useRef<Box | null>(null);
  const dirty = useRef(true);
  const [aspect, setAspect] = useState(1.6);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<string | null>(null);

  // ---- geometry for this view ---------------------------------------------------------------
  const tracks = useMemo(() => {
    const out = new Map<string, Track>();
    for (const l of links) {
      const a = byId.get(l.from), b = byId.get(l.to);
      if (!a || !b) continue;
      const [ca, cb] = [centre(a), centre(b)];
      const alongX = Math.abs(cb[0] - ca[0]) >= Math.abs(cb[1] - ca[1]);
      const lastAlongX = Math.abs(cb[1] - ca[1]) < 0.01 ? alongX : !alongX;
      out.set(l.id, track(route(ca, cb, trim(a, alongX), trim(b, lastAlongX), l.offset ?? 0)));
    }
    return out;
  }, [links, byId]);

  const floorBox = useMemo(() => {
    const xs = entities.flatMap((e) => [e.at[0], e.at[0] + sizeOf(e).w]);
    const ys = entities.flatMap((e) => [e.at[1], e.at[1] + sizeOf(e).d]);
    return { x0: Math.min(...xs) - 6, y0: Math.min(...ys) - 6, x1: Math.max(...xs) + 6, y1: Math.max(...ys) + 6 };
  }, [entities]);

  const target = useMemo(() => {
    const ids = focus.length ? focus : view.show;
    const boxes = ids.map((id) => byId.get(id)).filter((e): e is Entity => !!e).map(screenBox);
    return fit(boxes.length ? boxes : [union(entities.map(screenBox))], aspect);
  }, [focus, view.show, byId, entities, aspect]);

  // ---- size -----------------------------------------------------------------------------------
  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      size.current = { w: width, h: height };
      if (width > 0 && height > 0) setAspect(width / height);
      dirty.current = true;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Put every label at its anchor, kept inside the stage (cards sit above the anchor, tags centred).
  const cardSize = useRef(new Map<string, { w: number; h: number }>());
  // Reads only refs and the DOM, so one stable function serves every render and the ticker.
  const place = useCallback(() => {
    if (!vb.current) return;
    const { w: W, h: H } = size.current;
    for (const [id, el] of labelEls.current) {
      const a = anchors.current.get(id);
      if (!a) continue;
      let [px, py] = toScreen(vb.current, W, H, a);
      py += tagAt.current.get(id)?.dy ?? 0;
      // An entity outside the frame keeps no label: a clamped label would point at nothing.
      const outside = px < -8 || px > W + 8 || py < -8 || py > H + 40;
      el.style.visibility = outside ? "hidden" : "";
      const c = cardSize.current.get(id);
      if (c && W > c.w + 8) {
        px = Math.min(W - c.w / 2 - 4, Math.max(c.w / 2 + 4, px));
        py = id.startsWith("flow:") ? Math.min(H - c.h / 2 - 4, Math.max(c.h / 2 + 4, py)) : Math.min(H + 4, Math.max(c.h + 12, py));
      }
      el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
    }
  }, []);

  // ---- camera ---------------------------------------------------------------------------------
  useEffect(() => {
    const set = (b: Box) => {
      vb.current = b;
      svg.current?.setAttribute("viewBox", viewBoxOf(b));
      dirty.current = true;
    };
    const from = vb.current;
    if (!from) { set(target); return; }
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
    const anim = animate(mv, 1, { duration: CAMERA_S, ease: [...CAMERA_EASE] as [number, number, number, number] });
    return () => { anim.stop(); unsub(); };
  }, [target, reduced]);

  // ---- label collisions, once the camera settles -------------------------------------------
  useEffect(() => {
    const t = setTimeout(() => {
      // The wrapper is a 0x0 anchor; its first child is the visible card. Link tags start at
      // TAG_SPOTS[0] and may move to the other spots along their link before they give way.
      // Measure every tag from its first spot: put back any tag a previous pass moved.
      for (const id of tagAt.current.keys()) {
        const f = view.flows.find((x) => `flow:${x.link}` === id);
        const t = f && tracks.get(f.link);
        if (t) anchors.current.set(id, pointAt(t, t.length * TAG_SPOTS[0].t));
      }
      tagAt.current.clear();
      place();
      const { w: W, h: H } = size.current;
      const rects = [...labelEls.current.entries()].map(([id, el]) => {
        const r = (el.firstElementChild ?? el).getBoundingClientRect();
        const flow = id.startsWith("flow:") ? view.flows.find((f) => `flow:${f.link}` === id) : undefined;
        const t = flow && tracks.get(flow.link);
        const alts = t && vb.current ? TAG_SPOTS.slice(1).map((k) => {
          const [ax, ay] = toScreen(vb.current!, W, H, pointAt(t, t.length * TAG_SPOTS[0].t));
          const [bx, by] = toScreen(vb.current!, W, H, pointAt(t, t.length * k.t));
          return { dx: bx - ax, dy: by - ay + k.dy };
        }) : undefined;
        const priority = flow ? ((flow.fanout ?? 1) > 1 ? 3 : 2.5) : (byId.get(id)?.priority ?? 0) + (focus.includes(id) ? 10 : 0);
        return { id, x: r.left, y: r.top, w: r.width, h: r.height, priority, alts };
      });
      const layout = collide(rects.filter((r) => r.w > 0));
      for (const [id, k] of layout.moved) {
        const f = view.flows.find((x) => `flow:${x.link}` === id);
        const t = f && tracks.get(f.link);
        if (!t) continue;
        const spot = TAG_SPOTS[k + 1];
        tagAt.current.set(id, spot);
        anchors.current.set(id, pointAt(t, t.length * spot.t));
      }
      dirty.current = true;
      setCollapsed(layout.collapsed);
    }, reduced ? 250 : CAMERA_S * 1000 + 50);
    return () => clearTimeout(t);
  }, [target, reduced, byId, view, focus, tracks, place]);

  // ---- packets --------------------------------------------------------------------------------
  const tileCounts = useRef<number[]>([]);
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
    const lanes: Lane[] = view.flows.flatMap((flow) => {
      const link = links.find((l) => l.id === flow.link);
      const t = tracks.get(flow.link);
      if (!link || !t || !view.show.includes(link.from) || !view.show.includes(link.to)) return [];
      const burst = flow.fanout ? burstSize(flow.fanout) : 1;
      const to = byId.get(link.to)!;
      let laneTracks = [t];
      let onArrive: Lane["onArrive"];
      if (to.kind === "followers") {
        const src = byId.get(link.from)!;
        laneTracks = Array.from({ length: 12 }, (_, i) => {
          const c = tileCentre(to.at[0], to.at[1], i);
          return track(route(centre(src), c, trim(src, true), 0.2), PACKET_Z);
        });
        onArrive = (copy) => {
          const i = copy % 12;
          tileCounts.current[i] = tileCounts.current[i] >= STACK_MAX ? 1 : tileCounts.current[i] + 1;
          const tileEl = svg.current?.querySelector(`[data-tile="${i}"]`);
          tileEl?.querySelectorAll("[data-slab]").forEach((s, k) => s.setAttribute("visibility", k < tileCounts.current[i] ? "visible" : "hidden"));
        };
      } else {
        laneTracks = [liftTrack(t)];
      }
      return [{ op: flow.op, eventsPerSecond: visualRate(flow.perSecond), burst, tracks: laneTracks, onArrive }];
    });
    f.set(lanes);
  }, [view, links, tracks, byId, replay, reduced, maxPackets]);

  // ---- the ticker: packets and overlay --------------------------------------------------------
  const pausedRef = useRef(paused);
  useEffect(() => { pausedRef.current = paused; }, [paused]);
  const visible = useRef(true);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { visible.current = e.isIntersecting; }, { threshold: 0.05 });
    io.observe(wrap.current!);
    const tick = (_time: number, deltaMs: number) => {
      if (!visible.current || document.hidden) return; // paused offscreen or in a hidden tab
      if (!pausedRef.current) field.current?.step(Math.min(deltaMs, 100) / 1000);
      if (dirty.current) { dirty.current = false; place(); }
    };
    gsap.ticker.add(tick);
    return () => { gsap.ticker.remove(tick); io.disconnect(); };
  }, [place]); // place is stable: this runs once

  // Anchors change with the view; mark the overlay dirty so the ticker places new labels.
  useLayoutEffect(() => {
    for (const [id, el] of labelEls.current) {
      const child = el.firstElementChild as HTMLElement | null;
      if (child) cardSize.current.set(id, { w: child.offsetWidth, h: child.offsetHeight });
    }
    anchors.current.clear();
    for (const e of shown) {
      // Centred on the block, at the height of its back corner (the top face's highest point), so a
      // label never covers the block's back half.
      const [x, y, z] = topAnchor(e);
      anchors.current.set(e.id, [project(x, y, z)[0], project(e.at[0], e.at[1], z)[1]]);
    }
    for (const f of view.flows) {
      const t = tracks.get(f.link);
      const id = `flow:${f.link}`;
      if (t) anchors.current.set(id, pointAt(t, t.length * (tagAt.current.get(id) ?? TAG_SPOTS[0]).t));
    }
    // Place once synchronously so labels never flash at the origin.
    place();
  });

  // ---- held work: squares queued on the incoming links of a node that cannot keep up ----------
  const held = Object.entries(view.held).flatMap(([id, n]) => {
    const inLink = links.find((l) => l.to === id && view.show.includes(l.from) && view.links[l.id] && view.links[l.id] !== "off");
    const t = inLink && tracks.get(inLink.id);
    if (!t || n <= 0) return [];
    return Array.from({ length: n }, (_, k) => ({ key: `${id}-${k}`, at: pointAt(liftTrack(t), t.length - 6 - k * 9) }));
  });

  const pawnsFor = (id: string) => pawnCount(view.flows.filter((f) => links.find((l) => l.id === f.link)?.from === id).reduce((s, f) => s + f.perSecond, 0));
  const added = previousShow ? view.show.filter((id) => !previousShow.includes(id)) : [];
  const flagsAt = (id: string) => view.flags.filter((f) => f.at === id);
  const linkTags = view.flows.filter((f) => (f.fanout ?? 1) > 1 || reduced);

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
            return <LinkPath key={l.id} track={t} style={style} />;
          })}
        </g>
        <g ref={packetLayer} aria-hidden />
        <g aria-hidden>
          {held.map((h) => <rect key={h.key} x={h.at[0] - 3.5} y={h.at[1] - 3.5} width={7} height={7} fill={OP_COLOUR.read} stroke="#c2410c" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />)}
        </g>
        <g aria-hidden>
          <AnimatePresence initial={false}>
            {order.map((e) => (
              <motion.g
                key={e.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.15, ease: "easeOut" } }}
                transition={{ type: "spring", duration: 0.4, bounce: 0 }}
              >
                <EntityShape e={e} ghost={view.ghost.includes(e.id)} pawns={pawnsFor(e.id)} staticFill={reduced} />
              </motion.g>
            ))}
          </AnimatePresence>
        </g>
      </svg>

      <div className="scn-overlay">
        {shown.map((e) => {
          const util = view.util[e.id];
          const level = util === undefined ? null : levelOf(util);
          const isCollapsed = collapsed.has(e.id) && expanded !== e.id;
          const flags = flagsAt(e.id);
          return (
            <div
              key={e.id}
              ref={(el) => { if (el) labelEls.current.set(e.id, el); else labelEls.current.delete(e.id); }}
              className="scn-label"
              data-collapsed={isCollapsed || undefined}
            >
              {isCollapsed ? (
                <button type="button" className="scn-label-chip" aria-label={`Show label: ${e.label}`} onClick={() => setExpanded(e.id)}>
                  {isComponent(e.kind) ? <ComponentIcon type={e.kind} size={14} /> : <span className="scn-dot" />}
                  {level === "bad" && <Warn />}
                </button>
              ) : (
                <div className="scn-label-card" onClick={() => expanded === e.id && setExpanded(null)}>
                  {flags.map((f, i) => (
                    <span key={i} className="scn-flag" data-level={f.level}><Warn />{f.text}</span>
                  ))}
                  {util !== undefined && (
                    <span className="scn-pill num" data-level={level}>
                      <span className="scn-pill-bar" aria-hidden><span style={{ transform: `scaleX(${Math.min(1, util)})` }} /></span>
                      {level === "bad" && <Warn />}
                      {format(util, "pct")}
                      <span className="sr-only"> busy</span>
                    </span>
                  )}
                  <span className="scn-name">
                    {view.ghost.includes(e.id) ? <>{e.label} <em>to be designed</em></> : e.label}
                    {(e.instances ?? 1) > 4 && !view.ghost.includes(e.id) && <span className="scn-tag num">×{e.instances}</span>}
                    {view.tags[e.id] && <span className="scn-tag num">{view.tags[e.id]}</span>}
                  </span>
                </div>
              )}
            </div>
          );
        })}
        {linkTags.map((f) => (
          <div key={`flow:${f.link}`} ref={(el) => { const k = `flow:${f.link}`; if (el) labelEls.current.set(k, el); else labelEls.current.delete(k); }} className="scn-label scn-flowtag" data-collapsed={collapsed.has(`flow:${f.link}`) || undefined}>
            <span className="num" data-op={f.op}>
              {(f.fanout ?? 1) > 1 ? `×${format(f.fanout!, "int")}` : `${format(f.perSecond, "int")}/s`}
              {reduced && (f.fanout ?? 1) > 1 && <> per {links.find((l) => l.id === f.link)?.ops.includes("read") ? "read" : "post"}</>}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Packets ride just above the floor so they sit on the line, not under it.
function liftTrack(t: Track): Track {
  const pts = t.pts.map(([x, y]) => [x, y - PACKET_Z * 28] as Pt);
  return { pts, cum: t.cum, length: t.length };
}
