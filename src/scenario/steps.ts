// The eight steps of a scenario and the pure rules around them (order, countdown, which step shows
// the whiteboard). No React here so it is cheap to test.
export const STEPS = ["brief", "clarify", "estimate", "draw", "run", "reason", "reveal", "review"] as const;
export type Step = (typeof STEPS)[number];

export const STEP_LABEL: Record<Step, string> = {
  brief: "Brief",
  clarify: "Clarify",
  estimate: "Estimate",
  draw: "Draw",
  run: "Run",
  reason: "Reason",
  reveal: "Reveal",
  review: "Review",
};

// Brief, Clarify and Estimate are a centred panel on paper; the whiteboard fills the screen from Draw on.
export const showsBoard = (s: Step) => STEPS.indexOf(s) >= STEPS.indexOf("draw");

// Reveal and Review open only after the attempt is submitted, so no reference is seen early.
export const needsSubmit = (s: Step) => s === "reveal" || s === "review";

export function canEnter(target: Step, current: Step, submitted: boolean): boolean {
  if (needsSubmit(target) && !submitted) return false;
  // After submit the design is fixed: nothing earlier than Reveal is a place to go back to for editing,
  // but reading is harmless, so allow it. Forward jumps are limited to the next step.
  const i = STEPS.indexOf(target);
  const c = STEPS.indexOf(current);
  return i <= c + 1;
}

export const nextStep = (s: Step): Step => STEPS[Math.min(STEPS.indexOf(s) + 1, STEPS.length - 1)];

// m:ss, or h:mm:ss when over an hour. Negative time shows as 0:00.
export function formatCountdown(remainingMs: number): string {
  const total = Math.max(0, Math.ceil(remainingMs / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export const remainingMs = (startedAt: number, limitMin: number, now: number) => startedAt + limitMin * 60_000 - now;
