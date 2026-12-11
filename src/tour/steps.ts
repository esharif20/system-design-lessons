// The five steps of the walkthrough, in the order a learner meets them on a slice page. Captions are
// short on purpose: the board and the numbers do the explaining.
import type { Call } from "./tourModel";

export type StepId = "draw" | "understood" | "call" | "run" | "verdict";
export type Step = { id: StepId; title: string; caption: string };

export const STEPS: readonly Step[] = [
  { id: "draw", title: "Draw", caption: "Drag typed parts onto the board and join them with arrows. This one puts a cache in front of the database, so most redirects never reach it." },
  { id: "understood", title: "What I understood", caption: "Before anything runs, the board says back what it read: each box and what it is, and the path every request takes." },
  { id: "call", title: "Call it", caption: "Now commit to a claim about your own design: how much more load it takes, and which box gives way first. Once it is locked, it cannot change." },
  { id: "run", title: "Run", caption: "The simulator runs your board on the real engine, here in your browser. No account, no model, no cost." },
  { id: "verdict", title: "Verdict", caption: "The run marks your call against the numbers. Every call adds to a running calibration, so you learn how well you know your own designs." },
] as const;

// Locked in the call step. The cache-aside design holds at ×1 and breaks at ×2, so this is one step high.
export const TOUR_CALL: Call = { at: 3, first: "app" };

export const clampStep = (i: number) => Math.max(0, Math.min(STEPS.length - 1, i));
