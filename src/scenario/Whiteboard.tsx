"use client";
// Excalidraw, client only. Loaded through WhiteboardLoader (next/dynamic, ssr: false) so it never
// reaches the server or the other pages.
import "./noUnload"; // before Excalidraw mounts
import "@excalidraw/excalidraw/index.css";
import { CaptureUpdateAction, convertToExcalidrawElements, Excalidraw, newElementWith, viewportCoordsToSceneCoords } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ComponentType } from "@/src/contracts/components";
import type { DesignGraph } from "@/src/contracts/graph";
import type { Domain } from "@/src/contracts/scenario";
import { orderOutlines, snapArrows, upgradeBoard, type El } from "@/src/whiteboard/outline";
import { createComponentGroup, type Skeleton } from "@/src/whiteboard/palette";
import { SIZE } from "@/src/whiteboard/kit";
import { reidCopies } from "@/src/whiteboard/toGraph";
import { refitOnFonts } from "./boardFonts";
import { anyInView, boardToGraph, groupBox, pickSpawn, resolveEntitySelection, resolveSelection, sdmOf, type BoardElement, type Box, type Selected } from "./board";
import { badgeItems, isFull } from "./badges";
import { hits, place, zoomBox, zoomLine, type Rect, type Spot } from "./placement";
import { boardKeys } from "./boardKeys";
import { starterCards } from "./cards";
import { connectionDot } from "./connectionDot";
import { ConnectLayer, type Connecting } from "./ConnectLayer";
import { coversOf, fitBoxes, glide, makeRoom, PATHS } from "./fitBoxes";
import { DRAG_TYPE } from "./Palette";
import { firstPerComponent, overlayBoxes, type OverlayBox } from "./WhiteboardBoxes";
import { geoOf, readBackItems, ReadBackLayer, type Geo, type ReadBackProps } from "./WhiteboardReadBack";

export type BoardHandle = {
  add: (t: ComponentType, at?: { clientX: number; clientY: number }) => void;
  patch: (elementId: string, fn: (e: BoardElement) => BoardElement) => void;
  focus: (elementId: string) => void;
  overview: (minZoom?: number) => void; // minZoom: on a narrow board, readable labels over seeing it all
  reveal: () => void; // overview, but only when none of the design is in view
  keepClear?: (elementId: string, rightPx: number) => void; // pan so the element sits left of a panel this wide
  // GH-108, for the guided first run.
  arrowTool?: (on: boolean) => void; // on: stays the arrow tool after each arrow
  edit?: (fn: (els: readonly El[]) => readonly El[]) => void; // one undoable change to the drawing
  showRead?: (on: boolean) => void; // opens or closes "What I understood"
  // GH-121: brings these components (by node id) into view, clear of whatever lies over the board.
  show?: (ids: readonly string[]) => void;
  deselect?: () => void;
  connecting?: (c: Connecting | null) => void; // the arrow asked for, which a press on each box also makes
};
export type Selection = Selected;
export type EntitySelection = ReturnType<typeof resolveEntitySelection>;
type View = { scrollX: number; scrollY: number; zoom: number };

type ArrowType = "sharp" | "round" | "elbow";
const ARROW_TYPES: { type: ArrowType; label: string; hint: string; path: string }[] = [
  { type: "sharp", label: "Straight arrows", hint: "", path: "M4 16 16 4M9 4h7v7" },
  { type: "round", label: "Curved arrows", hint: "", path: "M4 16C4 8 8 4 16 4M12 1l4 3-4 3" },
  { type: "elbow", label: "Elbow arrows", hint: " Applies to new arrows only.", path: "M4 17V6h12M12 2l4 4-4 4" },
];
// Excalidraw's own A key picks the arrow tool and, pressed again, cycles these three.
const KEY_HINT = " Press A for the arrow tool, again to switch type.";
// The middle of each edge of a component's box, as fractions of its width and height.
const DOTS = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]] as const;
const typeOf = (e: BoardElement & { elbowed?: boolean; roundness?: unknown }): ArrowType => (e.elbowed ? "elbow" : e.roundness ? "round" : "sharp");

const busyText = (u: number) => (u * 100 > 999 ? "999%+" : `${Math.round(u * 100)}%`);

export type WhiteboardProps = {
  initial: unknown[];
  starter?: Skeleton[]; // what a board with nothing saved starts with (GH-108)
  utilisation: Record<string, { u: number; bottleneck: boolean }>; // by node id
  bottleneckGlow: boolean;
  pins?: Record<string, string>; // critique text by node id, shown beside that component
  onGraph: (graph: DesignGraph, warnings: string[], elements: readonly BoardElement[]) => void;
  onSelect: (s: Selection) => void;
  onDrill: (sdmId: string) => void; // only ever from an explicit action: Enter or the Notes button
  domain?: Domain; // data-model scenarios: a fresh board starts with a card for each entity
  onEntity?: (e: EntitySelection) => void;
  onHandle: (h: BoardHandle) => void;
  reducedMotion: boolean;
  locked?: boolean; // after submit the design is fixed
  onCrowded?: () => boolean; // the design does not fit: the host closes something and says whether it did
  readBack?: ReadBackProps; // "What I understood" (GH-94): shown when the learner turns it on
};

export default function Whiteboard({ initial, starter, utilisation, bottleneckGlow, pins = {}, onGraph, onSelect, onDrill, onHandle, reducedMotion, locked, domain, onEntity, readBack, onCrowded }: WhiteboardProps) {
  const [readOn, setReadOn] = useState(false);
  const [geo, setGeo] = useState<Geo[]>([]);
  const lastEls = useRef<readonly BoardElement[]>([]);
  const [folded, setFolded] = useState(false); // the list of paths, down to its title
  const asked = useRef(false); // the learner opened the list last, so it is not what folds
  const narrower = useRef(false); // the board's last change of size took some of its width
  const listAt = useRef<Rect | null>(null); // where the list was before it folded
  const crowded = useRef(onCrowded);
  useEffect(() => { crowded.current = onCrowded; }, [onCrowded]);
  const showRead = useCallback((on: boolean) => {
    asked.current = on;
    setFolded(false);
    setReadOn(on);
  }, []);
  const toggleRead = () => showRead(!readOn);
  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ scrollX: 0, scrollY: 0, zoom: 1 });
  const [boxes, setBoxes] = useState<OverlayBox[]>([]);
  const selected = useRef<Selection>(null);
  const [chosen, setChosen] = useState<string | null>(null); // the one selected component
  const card = useRef<string | null>(null);
  const [drawing, setDrawing] = useState(false); // the arrow tool is on
  const [connect, setConnect] = useState<Connecting | null>(null);
  const [missed, setMissed] = useState(0); // presses on empty board while an arrow is asked for
  const stopGlide = useRef(() => {});
  const glideEnd = useRef(0); // until then the view is still on its way to the last fit
  const lastFit = useRef<{ go: () => void; to: View } | null>(null); // the last fit, and where it left the view
  useEffect(() => () => stopGlide.current(), []);
  const [hovered, setHovered] = useState<string | null>(null);
  // The arrow type control: null while no arrow is selected and the arrow tool is off.
  const [arrow, setArrow] = useState<{ type: ArrowType | "mixed" } | null>(null);
  // Excalidraw's style panel covers the board, so it stays closed until the person asks for it.
  const [styleOpen, setStyleOpen] = useState(false);

  const refresh = useCallback(
    (els: readonly BoardElement[], app: { scrollX: number; scrollY: number; zoom: { value: number }; selectedElementIds: Record<string, boolean>; activeTool?: { type: string }; currentItemArrowType?: ArrowType }) => {
      setView((v) => (v.scrollX === app.scrollX && v.scrollY === app.scrollY && v.zoom === app.zoom.value ? v : { scrollX: app.scrollX, scrollY: app.scrollY, zoom: app.zoom.value }));
      const next = overlayBoxes(els);
      // Excalidraw fires onChange on every update, so only set state when something moved.
      setBoxes((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
      lastEls.current = els;
      const g = geoOf(els as never);
      setGeo((prev) => (JSON.stringify(prev) === JSON.stringify(g) ? prev : g));
      const ids = Object.keys(app.selectedElementIds).filter((k) => app.selectedElementIds[k]);
      const types = new Set(els.filter((e) => !e.isDeleted && e.type === "arrow" && app.selectedElementIds[e.id]).map(typeOf));
      const type = types.size > 1 ? "mixed" : types.size === 1 ? [...types][0] : app.activeTool?.type === "arrow" ? (app.currentItemArrowType ?? "round") : null;
      setArrow((prev) => (prev?.type === type ? prev : type && { type }));
      setDrawing(app.activeTool?.type === "arrow");
      const sel: Selection = resolveSelection(els, ids);
      if (sel?.elementId !== selected.current?.elementId) {
        selected.current = sel;
        setChosen(sel?.kind === "node" ? sel.sdmId : null);
        onSelect(sel);
      }
      const entity = resolveEntitySelection(els, ids);
      if ((entity?.elementId ?? null) !== card.current) {
        card.current = entity?.elementId ?? null;
        onEntity?.(entity);
      }
    },
    [onSelect, onEntity],
  );

  const handle = useCallback((): BoardHandle => {
    const api = () => apiRef.current!;
    const els = () => api().getSceneElements() as unknown as BoardElement[];
    // The list of paths in pixels from the board's corner, also while folded; null while it is off.
    const listRect = (): Rect | null => {
      const list = wrap.current!.querySelector(PATHS);
      if (!list) return wrap.current!.querySelector("[data-paths-title]") ? listAt.current : null;
      const [r, b] = [list.getBoundingClientRect(), wrap.current!.getBoundingClientRect()];
      return (listAt.current = { x: r.left - b.left, y: r.top - b.top, w: r.width, h: r.height });
    };
    const moveTo = (to: View) => {
      const app = api().getAppState();
      glideEnd.current = performance.now() + 350;
      stopGlide.current();
      stopGlide.current = glide({ scrollX: app.scrollX, scrollY: app.scrollY, zoom: app.zoom.value }, to, reducedMotion ? 0 : 300, (v) => api().updateScene({ appState: { scrollX: v.scrollX, scrollY: v.scrollY, zoom: { value: v.zoom as never } } }));
    };
    const fitTo = (find: () => View | null) => {
      const go = () => {
        const to = find();
        if (!to) return;
        lastFit.current = { go, to };
        moveTo(to);
      };
      go();
    };
    return {
      add(t, at) {
        const size = SIZE[t];
        const app = api().getAppState();
        let { x, y } = { x: 0, y: 0 };
        if (at) {
          const rect = wrap.current!.getBoundingClientRect();
          const p = viewportCoordsToSceneCoords({ clientX: at.clientX, clientY: at.clientY }, { ...app, offsetLeft: rect.left, offsetTop: rect.top } as never);
          x = p.x - size.w / 2;
          y = p.y - size.h / 2;
        } else {
          const boxes = (els().filter((e) => !e.isDeleted && e.type !== "arrow" && !e.containerId) as BoardElement[]).map((e) => ({ x: e.x ?? 0, y: e.y ?? 0, w: e.width ?? 0, h: e.height ?? 0 }));
          ({ x, y } = pickSpawn({ scrollX: app.scrollX, scrollY: app.scrollY, zoom: app.zoom.value, width: app.width, height: app.height, rem: parseFloat(getComputedStyle(document.documentElement).fontSize) || 16 }, boxes, size));
        }
        const sk = createComponentGroup(t, x, y);
        const made = convertToExcalidrawElements(sk as never);
        api().updateScene({ elements: [...api().getSceneElements(), ...made] });
        // A shape that landed below the visible board is brought into view, never left off screen.
        if (!at && y + size.h > (app.height - 72) / app.zoom.value - app.scrollY) {
          api().scrollToContent(made, { fitToViewport: false, animate: !reducedMotion, duration: 300 });
        }
      },
      patch(id, fn) {
        api().updateScene({ elements: api().getSceneElements().map((e) => (e.id === id ? (fn(e as unknown as BoardElement) as never) : e)) });
      },
      focus(id) {
        const el = api().getSceneElements().find((e) => e.id === id);
        if (el) api().scrollToContent(el, { fitToViewport: true, viewportZoomFactor: 0.3, animate: !reducedMotion, duration: 400 });
      },
      overview(minZoom) {
        fitTo(() => {
          const live = api().getSceneElements().filter((e) => !e.isDeleted);
          const app = api().getAppState();
          if (!live.length || !app.width || !app.height) return null;
          const boxes = live.map((e) => ({ x: e.x, y: e.y, w: e.width, h: e.height }));
          const size = { width: app.width, height: app.height };
          const bare = coversOf(wrap.current!, PATHS);
          const list = listRect();
          const without = fitBoxes(boxes, size, bare);
          const withList = list ? fitBoxes(boxes, size, [...bare, list]) : without;
          let [all, covers] = [withList, list ? [...bare, list] : bare];
          if (!minZoom || !all || !without) return all;
          if (window.innerWidth >= 1024) {
            const room = makeRoom({ withList: all.zoom, without: without.zoom }, minZoom, { asked: asked.current, narrower: narrower.current });
            if (!room.results && crowded.current?.()) { narrower.current = false; return null; } // fitted once the board has its new size
            if (list) setFolded(!room.list);
            if (!room.list) [all, covers] = [without, bare];
            if (all.zoom >= 0.25) return all; // small, but none of it cut off
          } else if (all.zoom >= (list ? Math.min(minZoom, 0.25) : minZoom)) return all;
          // Too small to read once it all fits: keep the zoom readable and start from the design's left
          // edge, under any card there, so the first parts show and the rest is a pan away.
          const z = Math.min(minZoom, 1);
          const x0 = Math.min(...boxes.map((b) => b.x)), y0 = Math.min(...boxes.map((b) => b.y));
          const bh = Math.max(...boxes.map((b) => b.y + b.h)) - y0;
          const top = Math.max(92, ...covers.filter((c) => c.h > 60 && c.h < app.height / 2 && c.x < app.width / 4 && c.y < app.height / 2).map((c) => c.y + c.h + 36));
          const tall = Math.max(app.height - top - (app.width < 730 ? 72 : 28), 120);
          return { zoom: z, scrollX: 16 / z - x0, scrollY: (top + Math.max(0, (tall - bh * z) / 2)) / z - y0 };
        });
      },
      keepClear(id, rightPx) {
        const el = api().getSceneElements().find((e) => e.id === id);
        if (!el) return;
        const app = api().getAppState();
        const z = app.zoom.value;
        const right = (el.x + el.width + app.scrollX) * z;
        const room = app.width - rightPx - 24;
        // Only pan when it fits beside the panel; a wider shape is left where it is.
        if (right > room && el.width * z < room) api().updateScene({ appState: { scrollX: app.scrollX - (right - room) / z } });
      },
      arrowTool(on) {
        api().setActiveTool(on ? { type: "arrow", locked: true } : { type: "selection" });
      },
      edit(fn) {
        const now = api().getSceneElementsIncludingDeleted() as unknown as El[];
        const next = fn(now);
        if (next !== now) api().updateScene({ elements: next as never, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
      },
      showRead,
      connecting: setConnect,
      deselect() {
        if (Object.values(api().getAppState().selectedElementIds).some(Boolean)) api().updateScene({ appState: { selectedElementIds: {}, selectedGroupIds: {} } });
      },
      show(ids) {
        fitTo(() => {
          const app = api().getAppState();
          const boxes = overlayBoxes(els()).filter((b) => ids.includes(b.sdmId)).map((b) => b.group);
          return fitBoxes(boxes, { width: app.width, height: app.height }, coversOf(wrap.current!));
        });
      },
      reveal() {
        const live = api().getSceneElements().filter((e) => !e.isDeleted);
        const app = api().getAppState();
        if (live.length && !anyInView(live, { scrollX: app.scrollX, scrollY: app.scrollY, zoom: app.zoom.value, width: app.width, height: app.height })) {
          api().scrollToContent(live, { fitToViewport: true, viewportZoomFactor: 0.85, animate: !reducedMotion, duration: 400 });
        }
      },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion, showRead]);

  // New arrows take the picked type. Selected ones switch between straight and curved only: turning an
  // arrow into or out of an elbow needs Excalidraw's own router, which its public API does not offer.
  function pickArrowType(type: ArrowType) {
    const api = apiRef.current!;
    const selectedIds = api.getAppState().selectedElementIds;
    let changed = false;
    const elements = api.getSceneElementsIncludingDeleted().map((e) => {
      if (type === "elbow" || e.type !== "arrow" || e.isDeleted || !selectedIds[e.id] || ("elbowed" in e && e.elbowed)) return e;
      changed = true;
      return newElementWith(e, { roundness: type === "round" ? { type: 2 } : null });
    });
    api.updateScene({
      ...(changed ? { elements, captureUpdate: CaptureUpdateAction.IMMEDIATELY } : {}),
      appState: { currentItemArrowType: type },
    });
  }

  useEffect(() => {
    if (apiRef.current) onHandle(handle());
  }, [handle, onHandle]);
  useEffect(() => {
    if (locked) return;
    const onKey = boardKeys(wrap.current!);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [locked]);
  // Labels are measured again once the board's font has arrived, or they draw clipped (GH-77). From
  // the first change, as Excalidraw has no scene before then.
  const [started, setStarted] = useState(false);
  useEffect(() => (started ? refitOnFonts(apiRef.current as never) : undefined), [started]);

  const initialData = useMemo(() => {
    const elements = !initial.length && starter ? convertToExcalidrawElements(starter as never) : initial.length || !domain ? upgradeBoard(initial as El[]) : convertToExcalidrawElements(starterCards(domain, window.innerWidth) as never);
    return { elements: elements as never, appState: { currentItemRoughness: 1, currentItemFontFamily: 1, currentItemArrowType: "round" as const, viewBackgroundColor: "transparent" } };
  }, [initial, starter, domain]);
  const onApi = useCallback((a: ExcalidrawImperativeAPI) => {
    apiRef.current = a;
    onHandle(handle());
  }, [handle, onHandle]);
  const onChange = useCallback((elements: readonly unknown[], app: unknown) => {
    const live = elements as readonly BoardElement[];
    if (live.length && apiRef.current) setStarted(true);
    const { graph, warnings } = boardToGraph(live);
    onGraph(graph, warnings, live);
    refresh(live, app as never);
    // Keeps arrows on the outlines (outline.ts). Never mid-gesture: Excalidraw is still writing then.
    const state = app as { activeTool?: { type: string }; selectedElementIds: Record<string, boolean>; cursorButton?: string; newElement?: unknown; multiElement?: unknown };
    const api = apiRef.current;
    if (!api || locked || state.cursorButton === "down" || state.newElement || state.multiElement) return;
    const all = api.getSceneElementsIncludingDeleted() as unknown as El[];
    const raised = state.activeTool?.type === "arrow" || all.some((e) => e.type === "arrow" && state.selectedElementIds[e.id]);
    const next = orderOutlines(snapArrows(reidCopies(all) as El[]), raised);
    if (next !== all) api.updateScene({ elements: next as never, captureUpdate: CaptureUpdateAction.NEVER });
  }, [onGraph, refresh, locked]);

  const unmoved = useCallback(() => {
    const [to, app] = [lastFit.current?.to, apiRef.current?.getAppState()];
    if (performance.now() < glideEnd.current) return true;
    return !!to && !!app && Math.abs(app.zoom.value - to.zoom) < 0.005 && Math.abs(app.scrollX - to.scrollX) < 2 && Math.abs(app.scrollY - to.scrollY) < 2;
  }, []);
  // The board changed size, as when results open: fitted again, unless the learner has moved the view since.
  useEffect(() => {
    if (!wrap.current || typeof ResizeObserver === "undefined") return;
    let t: ReturnType<typeof setTimeout> | undefined;
    let [w, h] = [0, 0]; // nothing while behind another tab
    let first = true;
    const seen = new ResizeObserver(() => {
      const [w1, h1] = [wrap.current?.clientWidth ?? 0, wrap.current?.clientHeight ?? 0];
      const seenBoth = w > 0 && w1 > 0;
      narrower.current = seenBoth && w1 < w - 20;
      if (narrower.current || (seenBoth && h1 < h - 20)) asked.current = false; // something else was opened since
      [w, h] = [w1, h1];
      if (first) { first = false; return; }
      clearTimeout(t);
      t = setTimeout(() => {
        if (wrap.current?.clientWidth && unmoved()) lastFit.current?.go();
      }, 180);
    });
    seen.observe(wrap.current);
    return () => { clearTimeout(t); seen.disconnect(); };
  }, [unmoved]);
  // The list of paths opened on top of a box: fitted again beside it. Closed: the space it had is used again.
  const wasRead = useRef(false);
  useEffect(() => {
    const closed = wasRead.current && !readOn;
    wasRead.current = readOn;
    if (folded || (!readOn && !closed)) return;
    const t = setTimeout(() => {
      if (closed) {
        if (unmoved()) lastFit.current?.go();
        return;
      }
      const [list, app] = [wrap.current?.querySelector("[data-read-back] section")?.getBoundingClientRect(), apiRef.current?.getAppState()];
      if (!list || !app || !wrap.current) return;
      const at = wrap.current.getBoundingClientRect(), z = app.zoom.value;
      const under = overlayBoxes(lastEls.current).some(({ group: g }) => {
        const x = at.left + (g.x + app.scrollX) * z, y = at.top + (g.y + app.scrollY) * z;
        return x < list.right && x + g.w * z > list.left && y < list.bottom && y + g.h * z > list.top;
      });
      if (under) lastFit.current?.go();
    }, 60);
    return () => clearTimeout(t);
  }, [readOn, folded, unmoved]);

  // The board as it last came to rest: its view, its size, and what lies over it, in pixels from its
  // corner (GH-123).
  const [rest, setRest] = useState<{ view: View; w: number; h: number; covers: readonly Box[]; spots?: ReadonlyMap<string, Spot> } | null>(null);
  const shown = useRef<ReadonlyMap<string, Spot>>(undefined);
  useEffect(() => {
    const look = () => {
      if (!wrap.current) return;
      const next = { view, w: wrap.current.clientWidth, h: wrap.current.clientHeight, covers: coversOf(wrap.current) };
      setRest((prev) => (prev && JSON.stringify({ ...prev, spots: undefined }) === JSON.stringify(next) ? prev : { ...next, ...(prev?.view.zoom === view.zoom && { spots: shown.current }) }));
    };
    let t = setTimeout(look, 200);
    const seen = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => { clearTimeout(t); t = setTimeout(look, 200); });
    if (wrap.current) seen?.observe(wrap.current);
    return () => { clearTimeout(t); seen?.disconnect(); };
  }, [view, chosen, arrow, readOn, folded]);

  const isRed = (u: { u: number; bottleneck: boolean }) => u.u > 1 || (bottleneckGlow && u.bottleneck);
  // The badges and the labels of "What I understood" are placed together, clear of every box, arrow and
  // text, and of the notes button under a chosen box.
  const z = view.zoom;
  // The slowest box's glow reaches past it.
  const reach = new Map(boxes.map((b): [string, Rect] => { const g = zoomBox(b.group, z); return [b.key, bottleneckGlow && utilisation[b.sdmId]?.bottleneck ? { x: g.x - 10, y: g.y - 10, w: g.w + 20, h: g.h + 20 } : g]; }));
  const ignored = readOn && readBack ? readBack.marks.filter((m) => m.kind === "ignored").flatMap((m) => geo.filter((g) => g.id === m.elementId && !g.path)) : [];
  // Labels are placed for where the board last came to rest, so they hold still as it is dragged and are
  // placed again once it stops. A new zoom moves them all anyway, so there the view is the live one.
  const { scrollX, scrollY } = rest?.view.zoom === z ? rest.view : view;
  const screen = (c: Rect): Rect => ({ ...c, x: c.x - scrollX * z, y: c.y - scrollY * z });
  const over = (rest?.covers ?? []).map(screen);
  const visible = rest?.w && rest.h ? screen({ x: 0, y: 0, w: rest.w, h: rest.h }) : undefined;
  // A box whose middle is under a card has nothing on screen to label.
  const under = new Set(boxes.filter((b) => { const g = zoomBox(b.group, z); return over.some((c) => hits(c, { x: g.x + g.w / 2, y: g.y + g.h / 2, w: 0, h: 0 })); }).map((b) => b.key));
  const spots = place(
    [
      // An idle component has no load to show.
      ...badgeItems(boxes.flatMap((b) => {
        const u = utilisation[b.sdmId];
        return u && u.u > 0 && !under.has(b.key) ? [{ key: `badge:${b.key}`, owner: b.key, group: reach.get(b.key)!, text: busyText(u.u), warn: isRed(u), busy: u.u }] : [];
      })),
      ...(readBack && readOn ? readBackItems(readBack.marks.filter((m) => !under.has(m.elementId)), geo, new Map(boxes.map((b) => [b.key, b.group])), z) : []),
    ],
    {
      // A shape around other boxes, such as a region, holds their labels too.
      boxes: [...[...reach].map(([key, r]) => ({ key, ...r })), ...ignored.filter((g) => !boxes.some((b) => hits(b.group, g))).map((g) => ({ key: g.id, ...zoomBox(g, z) }))],
      lines: geo.flatMap((g) => g.lines ?? []).map((l) => zoomLine(l, z)),
      rects: [
        ...geo.filter((g) => g.text && !boxes.some((b) => hits(b.group, g))).map((g) => zoomBox(g, z)),
        ...boxes.filter((b) => !locked && b.sdmId === chosen).map(({ group: g }) => ({ x: (g.x + g.w / 2) * z - 50, y: (g.y + g.h) * z + 10, w: 100, h: 40 })),
        ...over,
      ],
    },
    visible,
    rest?.view.zoom === z ? rest.spots : undefined,
  );
  useEffect(() => { shown.current = spots; });

  // A drag from a dot starts an arrow: switch to the arrow tool, then hand the press to the canvas,
  // once Excalidraw has the new tool and the outlines are on top.
  // The press lands on the box's edge, where the arrow belongs, wherever in the dot it was.
  function startArrow(e: React.PointerEvent, edge: { x: number; y: number }) {
    if (e.button !== 0) return;
    e.preventDefault();
    drawFrom(e, edge);
  }
  function drawFrom(e: Pick<React.PointerEvent, "pointerId" | "pointerType">, edge: { x: number; y: number }) {
    const canvas = wrap.current!.querySelector("canvas.interactive");
    if (!canvas) return;
    const rect = wrap.current!.getBoundingClientRect();
    const press = { bubbles: true, cancelable: true, clientX: rect.left + edge.x, clientY: rect.top + edge.y, button: 0, buttons: 1, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true };
    let released = false;
    const up = () => (released = true);
    window.addEventListener("pointerup", up, { once: true });
    apiRef.current!.setActiveTool({ type: "arrow", locked: connect !== null });
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        window.removeEventListener("pointerup", up);
        if (!released) canvas.dispatchEvent(new PointerEvent("pointerdown", press));
      }),
    );
  }

  return (
    <div
      ref={wrap}
      className={`relative h-full w-full ${styleOpen ? "" : "sdm-style-closed"}`}
      onPointerMove={(e) => {
        const rect = wrap.current!.getBoundingClientRect();
        const x = (e.clientX - rect.left) / view.zoom - view.scrollX;
        const y = (e.clientY - rect.top) / view.zoom - view.scrollY;
        const near = 12 / view.zoom; // as far out as a dot reaches
        const hit = boxes.findLast(({ group: g }) => x >= g.x - near && x <= g.x + g.w + near && y >= g.y - near && y <= g.y + g.h + near);
        setHovered(hit?.sdmId ?? null);
      }}
      onPointerLeave={() => setHovered(null)}
      // While an arrow is asked for, a press that misses both boxes would leave a line stuck to the
      // pointer. Ours, handed on by drawFrom, are not trusted events.
      onPointerDownCapture={(e) => {
        stopGlide.current();
        glideEnd.current = 0;
        if (connect && drawing && e.nativeEvent.isTrusted && e.button === 0 && (e.target as HTMLElement).matches("canvas.interactive")) {
          e.stopPropagation();
          setMissed((n) => n + 1);
        }
      }}
      onWheelCapture={() => { stopGlide.current(); glideEnd.current = 0; }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        const t = e.dataTransfer.getData(DRAG_TYPE) as ComponentType;
        if (t) {
          e.preventDefault();
          handle().add(t, { clientX: e.clientX, clientY: e.clientY });
        }
      }}
      // Enter opens the selected component's notes. Taken in the capture phase, before Excalidraw
      // uses it to edit the label. Zooming, pinching and double-clicking never open anything.
      onKeyDownCapture={(e) => {
        if (e.key !== "Enter" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || selected.current?.kind !== "node") return;
        if ((e.target as HTMLElement).closest("input, textarea, select, button, [contenteditable=true]")) return;
        e.preventDefault();
        e.stopPropagation();
        onDrill(selected.current.sdmId);
      }}
    >
      <Excalidraw
        excalidrawAPI={onApi}
        viewModeEnabled={locked}
        initialData={initialData}
        UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, toggleTheme: false } }}
        onChange={onChange as never}
      />
      {/* Hidden, not removed: Excalidraw places the Opacity slider's value from the slider's width when the
          panel mounts, and a panel with no layout has none, which put "100" on top of "0". */}
      <style>{".sdm-style-closed .App-menu__left{visibility:hidden}"}</style>
      {/* Beside Excalidraw's zoom and undo buttons, in rem as they are, so they never overlap at a larger
          root size. Where it shows its compact bottom bar instead, above that bar. */}
      {!locked && (
        <div data-board-tools className="absolute bottom-4 start-[16rem] z-10 flex items-end gap-2 [:has(.App-bottom-bar)>&]:bottom-20 [:has(.App-bottom-bar)>&]:start-3">
          {readBack && (
            <button type="button" aria-pressed={readOn} onClick={toggleRead} className={`min-h-9 rounded-lg border px-3 text-[0.8125rem] font-medium shadow-sm active:scale-[0.97] pointer-coarse:min-h-11 ${readOn ? "border-accent bg-accent text-paper" : "border-neutral-200 bg-white"}`}>
              What I understood{readBack.cards.length > 0 && <span className={`ms-1.5 rounded-full px-1.5 text-[11px] ${readOn ? "bg-paper text-accent" : "bg-accent text-paper"}`}>{readBack.cards.length}</span>}
            </button>
          )}
          {readBack && readOn && folded && (
            <button type="button" data-paths-title aria-expanded={false} onClick={() => { asked.current = true; setFolded(false); }} className="flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-grid-major bg-paper px-3 text-[0.8125rem] font-medium shadow-sm transition-colors hover:border-ink active:scale-[0.97]">
              How each request travels
              <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2.5 7.5 6 4l3.5 3.5" /></svg>
            </button>
          )}
          <button type="button" aria-pressed={styleOpen} onClick={() => setStyleOpen((o) => !o)} className="hidden min-h-9 rounded-lg border border-neutral-200 bg-white px-3 text-[0.8125rem] font-medium shadow-sm active:scale-[0.97] pointer-coarse:min-h-11 sm:block">
            {styleOpen ? "Hide style" : "Style"}
          </button>
          {arrow && (
            <div role="group" aria-label="Arrow type" className="flex overflow-hidden rounded-lg border border-neutral-200 bg-white shadow-sm">
              {ARROW_TYPES.map((a) => (
                <button key={a.type} type="button" aria-label={a.label} aria-pressed={arrow.type === a.type} title={`${a.label}.${a.hint}${KEY_HINT}`} onClick={() => pickArrowType(a.type)} className={`flex size-9 items-center justify-center pointer-coarse:size-11 ${arrow.type === a.type ? "bg-accent text-paper" : "text-ink hover:bg-accent-tint"}`}>
                  <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={a.path} /></svg>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {/* Utilisation badges follow their component as the camera moves. */}
      <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden={false}>
        {/* Where an arrow can start or end. Over the canvas while the arrow tool is on, so presses go through. */}
        {!locked && !connect && boxes.filter((b) => drawing || b.sdmId === hovered).flatMap(({ key, sdmId, group: g }) =>
          DOTS.map(([fx, fy]) => {
            const corner = { x: (g.x + view.scrollX) * view.zoom, y: (g.y + view.scrollY) * view.zoom };
            const dot = connectionDot(g, view.zoom, fx, fy);
            return <span
              key={`dot-${key}-${fx}-${fy}`}
              data-connection-dot={sdmId}
              aria-hidden
              onPointerDown={(e) => startArrow(e, { x: corner.x + g.w * fx * view.zoom, y: corner.y + g.h * fy * view.zoom })}
              style={{ left: corner.x + dot.x, top: corner.y + dot.y, width: dot.size, height: dot.size }}
              className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center justify-center ${drawing ? "" : "pointer-events-auto cursor-crosshair"}`}
            >
              <span className="size-2 rounded-full border border-paper bg-accent shadow-sm" />
            </span>;
          }),
        )}
        {!locked && connect && <ConnectLayer connect={connect} boxes={firstPerComponent(boxes)} view={view} missed={missed} reducedMotion={reducedMotion} onDrag={drawFrom} />}
        {/* Where each box is on screen, for a host that points at one. */}
        {starter && boxes.map(({ key, sdmId, group: g }) => (
          <span key={`at-${key}`} data-box={sdmId} aria-hidden className="absolute" style={{ left: (g.x + view.scrollX) * view.zoom, top: (g.y + view.scrollY) * view.zoom, width: g.w * view.zoom, height: g.h * view.zoom }} />
        ))}
        {readBack && readOn && <ReadBackLayer readBack={readBack} geo={geo} view={view} spots={spots} folded={folded} />}
        {boxes.filter((b) => pins[b.sdmId]).map((b) => (
          <div key={`pin-${b.key}`} style={{ left: (b.x + b.w + view.scrollX) * view.zoom + 8, top: (b.y + view.scrollY) * view.zoom }} className="pointer-events-auto absolute w-52 border border-[#9a6700] bg-[#fffaf0] p-2 text-xs leading-snug text-neutral-800 shadow-sm">
            {pins[b.sdmId]}
          </div>
        ))}
        {/* Under the whole drawing, not the outline: the funnel's neck and the laptop's base hang below it. */}
        {!locked && firstPerComponent(boxes).filter((b) => b.sdmId === chosen).map(({ key, sdmId, group: g }) => (
          <button key={`notes-${key}`} type="button" onClick={() => onDrill(sdmId)} style={{ left: (g.x + g.w / 2 + view.scrollX) * view.zoom, top: (g.y + g.h + view.scrollY) * view.zoom + 12 }} className="pointer-events-auto absolute min-h-9 -translate-x-1/2 whitespace-nowrap rounded-lg border border-accent bg-paper px-3 text-[13px] font-medium text-accent shadow-sm active:scale-[0.97]">
            Open notes
          </button>
        ))}
        {boxes.map((b) => {
          const u = utilisation[b.sdmId];
          if (!u || u.u <= 0) return null;
          const badge = spots.get(`badge:${b.key}`);
          const spot = badge ?? reach.get(b.key)!;
          const red = isRed(u);
          const tone = red ? "#c2410c" : u.u >= 0.85 ? "#9a6700" : "#004add";
          const at = { left: view.scrollX * view.zoom + spot.x, top: view.scrollY * view.zoom + spot.y };
          const words = <>{busyText(u.u)}<span className="sr-only"> busy{red ? ", over capacity" : ""}</span></>;
          return (
            <div key={b.key}>
              {bottleneckGlow && u.bottleneck && <div style={{ left: (b.x + view.scrollX) * view.zoom, top: (b.y + view.scrollY) * view.zoom, width: b.w * view.zoom, height: b.h * view.zoom }} className="absolute"><div className="absolute -inset-2 rounded-2xl border-2 border-[#c2410c] bg-[#c2410c]/5 motion-safe:animate-pulse" /></div>}
              {!badge ? (
                <span data-ring={b.sdmId} style={{ ...at, width: spot.w, height: spot.h, outlineColor: tone }} className={`absolute rounded-[3px] ${over.some((c) => hits(c, spot)) ? "" : "outline-2 outline-offset-1"}`}><span className="sr-only">{words}</span></span>
              ) : (
                <span
                  data-badge={b.sdmId}
                  className={`absolute flex items-center justify-center gap-[6px] whitespace-nowrap rounded-full border bg-white font-medium tabular-nums ${isFull(badge) ? "text-[12px] leading-none" : "text-[10px] leading-none"}`}
                  style={{ ...at, width: spot.w, height: spot.h, borderColor: tone, color: tone }}
                  title="Utilisation at the busiest test case"
                >
                  {isFull(badge) && (
                    <span className="h-[6px] w-[32px] shrink-0 overflow-hidden rounded-full bg-neutral-200" aria-hidden>
                      <span className="block h-full rounded-full" style={{ width: `${Math.min(100, u.u * 100)}%`, background: tone }} />
                    </span>
                  )}
                  {isFull(badge) && red && <span aria-hidden>⚠</span>}
                  <span>{words}</span>
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
