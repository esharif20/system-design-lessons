// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { QUEUE_CHALLENGES, runQueue } from "@/src/labs/queue";
import type { QueueReply, QueueRequest } from "@/src/labs/queue.worker";
import { QueueLab } from "./QueueLab";

const sent: QueueRequest[] = [];
class FakeWorker {
  onmessage: ((e: MessageEvent<QueueReply>) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(m: QueueRequest) {
    sent.push(m);
    setTimeout(() => this.onmessage?.({ data: { id: m.id, result: runQueue(m.settings, m.events, m.seed, m.seconds) } } as MessageEvent<QueueReply>));
  }
  terminate() {}
}
beforeEach(() => {
  sent.length = 0;
  localStorage.clear();
  vi.stubGlobal("Worker", FakeWorker);
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const wait = { timeout: 5000 };
const answer = () => document.querySelector("[data-answer]")?.textContent ?? "";

it("asks first, keeps the actions off until the run, then answers in words", async () => {
  const onRun = vi.fn();
  render(<QueueLab onRun={onRun} />);
  expect(screen.queryByRole("button", { name: "Kill a consumer" })).toBeNull();
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(document.querySelector("input, select")).toBeNull();
  expect(answer()).toBe("");
  fireEvent.click(screen.getByRole("radio", { name: "Falls behind" }));
  fireEvent.click(screen.getByRole("button", { name: "Run it" }));
  // reduced motion: no playback, the end of the run at once
  await waitFor(() => expect(answer()).toContain("Not quite: keeps up."), wait);
  expect(answer()).toContain("The group kept up");
  // onRun fires from an effect after the answer paints; under load the two can land a tick apart.
  await waitFor(() => expect(onRun).toHaveBeenCalledTimes(1), wait);
  expect(document.querySelectorAll("[data-partition]")).toHaveLength(6);
  expect(screen.getByRole("img", { name: /Messages waiting, by partition/ })).toBeTruthy();
});

it("a kill after the run runs it on, with a rebalance and redelivery", async () => {
  render(<QueueLab />);
  fireEvent.click(await screen.findByRole("button", { name: "Run without guessing" }, wait));
  await waitFor(() => expect(answer()).toContain("kept up"), wait);
  fireEvent.click(screen.getByRole("button", { name: "Kill a consumer" }));
  await waitFor(() => expect(answer()).toContain("1 rebalance stopped the group"), wait);
  expect(answer()).toContain("processed twice");
  expect(sent.at(-1)!.seconds).toBe(91);
  expect(sent.at(-1)!.events).toEqual([{ kind: "kill", at: 60.9 }]);
});

it("the poison message stalls its partition until the dead-letter queue is switched on", async () => {
  render(<QueueLab scene={QUEUE_CHALLENGES[2]} />);
  await screen.findByRole("button", { name: "Run without guessing" }, wait);
  fireEvent.click(screen.getByRole("radio", { name: "Its partition waits" }));
  fireEvent.click(screen.getByRole("button", { name: "Run it" }));
  await waitFor(() => expect(answer()).toContain("Partition 1 is stuck"), wait);
  expect(answer()).toContain("You guessed right.");
  expect(document.querySelector('[data-partition="1"]')!.hasAttribute("data-stuck")).toBe(true);
  fireEvent.click(screen.getByRole("radio", { name: "On" }));
  await waitFor(() => expect(answer()).toContain("Solved."), wait);
  expect(document.querySelector("[data-stuck]")).toBeNull();
  expect(localStorage.getItem("labs:solved")).toContain("queue-poison");
});

it("offers free play and three challenges", async () => {
  render(<QueueLab />);
  expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Free play", "Drain the backlog", "One hot key", "A poison message"]);
  fireEvent.click(screen.getByRole("tab", { name: "One hot key" }));
  expect(screen.getByText(/Will adding consumers fix it/)).toBeTruthy();
});

it("plays the run back, and an action lands at the moment it is pressed", async () => {
  window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as never;
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (f: (t: number) => void) => setTimeout(() => f((now += 100)), 5) as unknown as number);
  vi.stubGlobal("cancelAnimationFrame", (id: number) => clearTimeout(id));
  render(<QueueLab />);
  fireEvent.click(await screen.findByRole("button", { name: "Run without guessing" }, wait));
  await screen.findByRole("button", { name: "Pause" });
  await waitFor(() => expect(Number(screen.getByText(/ s of 60 s/).textContent!.split(" ")[0])).toBeGreaterThan(3), wait);
  fireEvent.click(screen.getByRole("button", { name: "Add a consumer" }));
  expect(answer()).toBe(""); // still playing
  await waitFor(() => expect(sent.at(-1)!.events).toHaveLength(1), wait);
  const { at } = sent.at(-1)!.events[0];
  expect(at).toBeGreaterThan(3);
  expect(at).toBeLessThan(60);
  fireEvent.click(screen.getByRole("button", { name: "Pause" }));
  expect(screen.getByRole("button", { name: "Play" })).toBeTruthy();
});

it("draws the idle stage before Run: producer, empty partitions, consumers attached", () => {
  render(<QueueLab />);
  const idle = document.querySelector("[data-idle-stage]")!;
  expect(idle).toBeTruthy();
  expect(idle.textContent).toContain("Producer");
  expect(idle.querySelectorAll("[data-partition]")).toHaveLength(6);
  // range assignor, two consumers: P0-P2 to C0, P3-P5 to C1
  expect(idle.querySelector('[data-partition="0"]')!.textContent).toContain("read by C0");
  expect(idle.querySelector('[data-partition="5"]')!.textContent).toContain("read by C1");
});
