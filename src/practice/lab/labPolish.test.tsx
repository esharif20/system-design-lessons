// @vitest-environment jsdom
// Neon labs review #1: a challenge's goal is drawn on the chart, the LSM result cards hold their place
// while a run replays, and Zipf popularity is said in plain words.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CACHE_CHALLENGES } from "@/src/labs/challenges";
import { CacheLab } from "./CacheLab";
import { LsmLab } from "./LsmLab";

class SilentWorker {
  onmessage = null;
  onerror = null;
  postMessage() {} // never answers: the lab stays mid-run
  terminate() {}
}
beforeEach(() => {
  vi.stubGlobal("Worker", SilentWorker);
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("draws the challenge's target as a dashed line with its value", () => {
  const c = CACHE_CHALLENGES.find((x) => x.id === "size-for-80")!;
  expect(c.target).toBe(0.8);
  const { container } = render(<CacheLab traffic={c.traffic} target={c.target} />);
  expect(screen.getByText("target 80%")).toBeTruthy();
  expect(container.querySelector("[data-target-line]")).toBeTruthy();
});

it("glosses Zipf popularity for a beginner", () => {
  render(<CacheLab traffic={{ keyspace: 100_000, skew: 1 }} />);
  expect(screen.getByText("Popularity").nextElementSibling!.textContent).toContain(", skew 1: a few hot keys, a long tail");
  // Zipf itself carries a hover definition.
  expect(screen.getByRole("button", { name: "Zipf" })).toBeTruthy();
});

it("shows the four LSM result cards with placeholders while the run replays", () => {
  render(<LsmLab workload={{ ops: 20_000, writeShare: 0.5, deleteShare: 0, absentShare: 0.5, keyspace: 10_000, skew: 0.8, seed: 1 }} start={{}} controls={[]} />);
  for (const label of ["Write amplification", "Disk reads per get", "Reads for a missing key", "Space used"]) expect(screen.getByText(label)).toBeTruthy();
  expect(screen.getAllByText("…").length).toBeGreaterThanOrEqual(4);
  expect(screen.getByText("Zipf skew 0.8: a few hot keys, a long tail", { exact: false })).toBeTruthy();
});

// Neon labs review #3: the way back to the board is in view while the run is still going.
it("shows 'Use measured' from the start, disabled until the run settles", () => {
  render(<CacheLab traffic={{ keyspace: 20_000, skew: 1 }} modelRate={0.9} onUseMeasured={() => {}} stickyFooter />);
  const b = screen.getByRole("button", { name: "Use measured" }) as HTMLButtonElement;
  expect(b.disabled).toBe(true);
  expect(screen.getByText("Make your guess, then run it.")).toBeTruthy();
});
