// Where the playhead is. Real hops run from microseconds to seconds, so playback gives every hop a
// moment on screen and shares the rest by how long it really took; the bars stay to scale.
import type { Hop } from "@/src/sim/des";

export const hopMs = (h: Hop) => h.travelMs + h.waitMs + h.workMs;
const EACH_MS = 350;
const SHARED_MS = 2600;

export function dwell(hops: Hop[]): number[] {
  const total = hops.reduce((s, h) => s + hopMs(h), 0) || 1;
  return hops.map((h) => EACH_MS + (SHARED_MS * hopMs(h)) / total);
}

// How far through each hop the request is after `t` ms of playback, 0 to 1.
export function progress(dwells: number[], t: number): number[] {
  let from = 0;
  return dwells.map((d) => {
    const p = Math.min(1, Math.max(0, (t - from) / d));
    from += d;
    return p;
  });
}
