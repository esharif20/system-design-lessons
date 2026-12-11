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
  await screen.findByText("Write amplification", undefined, { timeout: 3000 });
  expect(screen.getByText(/^L0$/)).toBeTruthy();
  expect(screen.getByText("no filters")).toBeTruthy();
  expect(onRun).toHaveBeenLastCalledWith({ memtableKeys: 500, bitsPerKey: 0 }, expect.objectContaining({ bloomChecks: 0 }));
  fireEvent.change(screen.getByLabelText("Bloom filter"), { target: { value: "10" } });
  await waitFor(() => expect(onRun).toHaveBeenLastCalledWith({ memtableKeys: 500, bitsPerKey: 10 }, expect.objectContaining({ bloomBytes: expect.any(Number) })), { timeout: 3000 });
  expect(sent.at(-1)!.config.bitsPerKey).toBe(10);
  expect(screen.queryByText("no filters")).toBeNull();
});

it("shows a B-tree as counted pages, with no levels to draw", async () => {
  render(<LsmLab workload={{ ...workload, writeShare: 0.9 }} start={{ engine: "btree" }} controls={["engine", "pageBytes"]} />);
  await screen.findByText("B-tree, counted", undefined, { timeout: 3000 });
  expect(screen.queryByText(/^L0$/)).toBeNull();
  expect(screen.getByRole("radio", { name: "B-tree" }).getAttribute("aria-checked")).toBe("true");
});

it("does not rerun when the parent passes an equal workload again", async () => {
  const { rerender } = render(<LsmLab workload={{ ...workload }} start={{}} controls={["bitsPerKey"]} />);
  await screen.findByText("Write amplification", undefined, { timeout: 3000 });
  const before = sent.length;
  rerender(<LsmLab workload={{ ...workload }} start={{}} controls={["bitsPerKey"]} />);
  await new Promise((r) => setTimeout(r, 300));
  expect(sent.length).toBe(before);
});
