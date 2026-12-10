// Chapter 2's scenes are conceptual: few steps carry flows, chips or busy levels. `step` fills the
// empty parts so each scene file holds only what its step shows.
import type { Metrics, StepSpec } from "@/src/scene/types";

type Authored = Omit<StepSpec, "util" | "chips" | "flows" | "links" | "changed"> & Partial<Pick<StepSpec, "util" | "chips" | "flows" | "links" | "changed">>;

export const step = (s: Authored): StepSpec => ({ util: {}, chips: [], flows: [], links: {}, changed: [], ...s });

// The packet rate every chapter 2 flow uses: it sets how many packets are drawn and is never shown.
export const CH2_METRICS: Metrics = { rps: 600 };

export const CH2_NOTE = "Packets illustrate. Names and facts are the book's; anything marked (example) is ours.";
