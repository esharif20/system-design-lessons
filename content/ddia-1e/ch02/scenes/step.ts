// Chapter 2's scenes are conceptual: few steps carry flows, chips or busy levels. `step` fills the
// empty parts so each scene file holds only what its step shows.
import type { Metrics, StepSpec } from "@/src/scene/types";

type Authored = Omit<StepSpec, "util" | "chips" | "flows" | "links" | "changed"> & Partial<Pick<StepSpec, "util" | "chips" | "flows" | "links" | "changed">>;

export const step = (s: Authored): StepSpec => ({ util: {}, chips: [], flows: [], links: {}, changed: [], ...s });

// The packet rate every chapter 2 flow uses: it sets how many packets are drawn and is never shown.
export const CH2_METRICS: Metrics = { rps: 600 };

export const CH2_NOTE = "Packets illustrate. Book names and numbers come from the chapter; sample records, layouts and warning flags are ours.";

// A block's floor position from where it should sit on screen (x across, y down, in px at scale 1),
// for scenes laid out as screen rows and columns joined by direct links. w and d are its footprint.
export const onScreen = (X: number, Y: number, w: number, d: number): [number, number] => [
  Math.round(((X / 28 + Y / 14) / 2 - w / 2) * 100) / 100,
  Math.round(((Y / 14 - X / 28) / 2 - d / 2) * 100) / 100,
];
