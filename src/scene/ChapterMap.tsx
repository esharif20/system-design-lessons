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

export function ChapterMap({ map }: { map: ChapterMapSpec }) {
  // Server render and first paint are still; motion starts only once we know it is welcome.
  const reduced = useSyncExternalStore(subscribeReduced, () => matchMedia(REDUCED).matches, () => true);
  // A phone card is too small for the captions under each name: it keeps the names only, and the
  // caption below the card says what the map shows.
  const phone = useSyncExternalStore(subscribePhone, () => matchMedia(PHONE).matches, () => false);
  const step = useMemo(() => {
    const s = bindStep(map.scene.steps[0], map.metrics);
    if (!phone) return s;
    const show = map.phoneShow ? s.show.filter((id) => map.phoneShow!.includes(id)) : s.show;
    return { ...s, show, camera: { ...s.camera, focus: show }, tags: {}, linkTags: {} };
  }, [map, phone]);
  return (
    <div className="scn-shell absolute inset-0" style={SHELL_RESET} data-map={map.chapter}>
      <Scene
        entities={map.scene.entities}
        links={map.scene.links}
        view={step}
        focus={step.camera.focus}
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
