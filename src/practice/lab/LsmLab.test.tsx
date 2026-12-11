// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { runLsm, type LsmWorkload } from "@/src/labs/lsm";
import type { LsmReply, LsmRequest } from "@/src/labs/lsm.worker";
import { LsmLab } from "./LsmLab";

const sent: LsmRequest[] = [];
class FakeWorker {
  onmessage: ((e: MessageEvent<LsmReply>) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(m: LsmRequest) {
    sent.push(m);
    setTimeout(() => this.onmessage?.({ data: { id: m.id, result: runLsm(m.config, m.workload, m.points) } } as MessageEvent<LsmReply>));
  }
  terminate() {}
}
beforeEach(() => {
  sent.length = 0;
  vi.stubGlobal("Worker", FakeWorker);
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const workload: LsmWorkload = { ops: 20_000, writeShare: 0.5, deleteShare: 0, absentShare: 0.9, keyspace: 10_000, skew: 0, seed: 1 };

it("runs the engine, draws the levels and counters, and reruns when a setting changes", async () => {
  const onRun = vi.fn();
  render(<LsmLab workload={workload} start={{ memtableKeys: 500, bitsPerKey: 0 }} controls={["bitsPerKey", "compaction"]} onRun={onRun} />);
  // The cards stand from the start; this hint is the counted run's, so the replay has ended.
  await screen.findByText("No filters, so every SSTable in range is read.", undefined, { timeout: 3000 });
  expect(screen.getByText(/^L0$/)).toBeTruthy();
  expect(screen.getByText(/^L1$/)).toBeTruthy();
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.getByText("No filters, so every SSTable in range is read.")).toBeTruthy();
  // with reduced motion the get is shown whole: no filters, so every SSTable in range is read
  expect(screen.getByText(/^Not there after \d+ disk reads?: .*read with no filter to ask\.$/)).toBeTruthy();
  expect(onRun).toHaveBeenLastCalledWith({ memtableKeys: 500, bitsPerKey: 0 }, expect.objectContaining({ bloomChecks: 0 }));
  const more = screen.getByRole("button", { name: "More: bloom filter" });
  for (let i = 0; i < 5; i++) fireEvent.click(more);
  expect(screen.getByRole("spinbutton", { name: "Bloom filter" }).getAttribute("aria-valuetext")).toBe("10 bits a key");
  await waitFor(() => expect(onRun).toHaveBeenLastCalledWith({ memtableKeys: 500, bitsPerKey: 10 }, expect.objectContaining({ bloomBytes: expect.any(Number) })), { timeout: 3000 });
  expect(sent.at(-1)!.config.bitsPerKey).toBe(10);
  // the tiles say what changed since the last run, in colour, against the old figure
  await screen.findByText(/by a bloom filter/, undefined, { timeout: 3000 });
  expect(screen.getAllByText(/^from /).length).toBeGreaterThan(0);
});

it("shows a B-tree as counted pages, with no levels to draw", async () => {
  render(<LsmLab workload={{ ...workload, writeShare: 0.9 }} start={{ engine: "btree" }} controls={["engine", "pageBytes"]} />);
  await screen.findByText("One update to a B-tree", undefined, { timeout: 3000 });
  expect(screen.queryByText(/^L0$/)).toBeNull();
  expect(screen.getByRole("radio", { name: "B-tree" }).getAttribute("aria-checked")).toBe("true");
});

it("does not rerun when the parent passes an equal workload again", async () => {
  const { rerender } = render(<LsmLab workload={{ ...workload }} start={{}} controls={["bitsPerKey"]} />);
  await screen.findByText(/^L0$/, undefined, { timeout: 3000 }); // the run has landed and replayed
  const before = sent.length;
  rerender(<LsmLab workload={{ ...workload }} start={{}} controls={["bitsPerKey"]} />);
  await new Promise((r) => setTimeout(r, 300));
  expect(sent.length).toBe(before);
});

it("guided: asks for a guess first, runs nothing until Run, then answers in words", async () => {
  render(<LsmLab workload={workload} start={{ memtableKeys: 500 }} controls={["compaction", "compactionRate"]} guided />);
  expect(screen.getByText(/For each byte it writes, how many bytes will this engine write to disk\?/)).toBeTruthy();
  expect(screen.getByRole("slider", { name: "Your guess at the write amplification" })).toBeTruthy();
  await new Promise((r) => setTimeout(r, 200));
  expect(sent).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Run it" }));
  await screen.findByText(/^\d+(\.\d)?×: each byte you wrote reached disk about \d+ times?\.$/, undefined, { timeout: 3000 });
  expect(screen.getByText(/^You guessed 2\.0×/)).toBeTruthy();
  // Bandwidth is an advanced setting, folded under More settings.
  expect(screen.getByText("Compaction bandwidth").closest("details")).toBeTruthy();
});
