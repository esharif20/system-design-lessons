"use client";
// A chapter at a glance on the book page card (GH-53): one map step drawn by the lesson's own Scene,
// so the card uses the same blocks, glyphs and colours. Packets loop gently; with reduced motion
// the map is still.
import { useMemo, useSyncExternalStore } from "react";
import { bindStep } from "./bind";
import { Scene } from "./Scene";
import type { ChapterMapSpec } from "./types";
import "./scene.css";

const REDUCED = "(prefers-reduced-motion: reduce)";
const PHONE = "(max-width: 639px)";
const watch = (q: string) => (cb: () => void) => {
  const m = matchMedia(q);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
const subscribeReduced = watch(REDUCED);
const subscribePhone = watch(PHONE);

// The scene kit's colour variables live on .scn-shell; the card keeps them but none of the lesson
// shell's padding, grid, height or tint.
const SHELL_RESET = { padding: 0, display: "block", height: "auto", background: "transparent", overflow: "visible" } as const;

// phoneAt moves blocks for a phone card that is too narrow for the desktop layout; phoneNote says in
// the caption what the phone figure has no room to draw.
export type MapSpec = ChapterMapSpec & { phoneAt?: Record<string, [number, number]>; phoneNote?: string };

// What a card draws. A phone card keeps the names only, without the captions under them.
export function mapView(map: MapSpec, phone: boolean) {
  const s = bindStep(map.scene.steps[0], map.metrics);
  const { entities, links } = map.scene;
  if (!phone) return { entities, links, view: s };
  const show = map.phoneShow ? s.show.filter((id) => map.phoneShow!.includes(id)) : s.show;
  return {
    entities: entities.map((e) => (map.phoneAt?.[e.id] ? { ...e, at: map.phoneAt[e.id] } : e)),
    links,
    view: { ...s, show, camera: { ...s.camera, focus: show }, tags: {}, linkTags: {} },
  };
}

export function ChapterMap({ map }: { map: MapSpec }) {
  // Server render and first paint are still; motion starts only once we know it is welcome.
  const reduced = useSyncExternalStore(subscribeReduced, () => matchMedia(REDUCED).matches, () => true);
  const phone = useSyncExternalStore(subscribePhone, () => matchMedia(PHONE).matches, () => false);
  const { entities, links, view } = useMemo(() => mapView(map, phone), [map, phone]);
  return (
    <div className="scn-shell absolute inset-0" style={SHELL_RESET} data-map={map.chapter}>
      <Scene
        entities={entities}
        links={links}
        view={view}
        focus={view.camera.focus}
        reduced={reduced}
        paused={false}
        replay={0}
        maxPackets={24}
        speed={0.6}
        label={map.caption}
      />
    </div>
  );
}
