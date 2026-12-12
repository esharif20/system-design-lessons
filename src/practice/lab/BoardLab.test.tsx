// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { GraphNode } from "@/src/contracts";
import { traceCache } from "@/src/labs/cache";
import type { CacheReply, CacheRequest } from "@/src/labs/cache.worker";
import { CacheLabButton } from "./BoardLab";

// The Worker runs the real lab in the same thread, so the panel shows real seeded counts.
class FakeWorker {
  static dies = false;
  onmessage: ((e: MessageEvent<CacheReply>) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage({ id, runs, points }: CacheRequest) {
    setTimeout(() => {
      if (FakeWorker.dies) return this.onerror?.();
      const [first, ...rest] = runs;
      this.onmessage?.({ data: { id, trace: traceCache(first, points), others: rest.map((r) => traceCache(r, 0).result), ms: 1 } } as MessageEvent<CacheReply>);
    });
  }
  terminate() {}
}

beforeEach(() => {
  FakeWorker.dies = false;
  vi.stubGlobal("Worker", FakeWorker);
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const cache = (params: Record<string, number>): GraphNode => ({ id: "cache", type: "cache", profile: "generic", params }) as GraphNode;
const problem = { lab: { cache: { keyspace: 10_000, skew: 1 } } };

it("shows nothing for a node that is not a cache", () => {
  const { container } = render(<CacheLabButton problem={problem} node={{ ...cache({}), type: "database" } as GraphNode} board="b" onParams={() => {}} />);
  expect(container.textContent).toBe("");
});

it("runs the real cache, compares it with the model, and hands the measured rate over", async () => {
  const onParams = vi.fn();
  const node = cache({ hitRate: 0.9, instances: 2, capacityKeys: 1_000 });
  const { rerender } = render(<CacheLabButton problem={problem} node={node} board="b" onParams={onParams} />);
  fireEvent.click(screen.getByRole("button", { name: "Run it for real" }));
  // Guided: one plain question and a guess before the first run.
  expect(screen.getByText(/Your cache holds 10% of the 10,000 keys\. How many reads will it answer\?/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Run it" }));
  const expected = traceCache({ policy: "lru", capacity: 1_000, keyspace: 10_000, skew: 1, requests: 200_000, seed: 1 }, 0).result.hitRate;
  const pct = `${Math.round(expected * 100)}%`;
  await waitFor(() => expect(screen.getByText(`Model assumed 90%; measured ${pct} with your size and LRU.`)).toBeTruthy(), { timeout: 3000 });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: `Use measured (${pct})` })));
  expect(onParams).toHaveBeenCalledWith({ hitRate: Math.round(expected * 1000) / 1000, instances: 2, capacityKeys: 1_000 });
  rerender(<CacheLabButton problem={problem} node={cache(onParams.mock.calls[0][0])} board="b" onParams={onParams} />);
  expect(screen.getByText("measured")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Go back to the usual rate" }));
  expect(onParams).toHaveBeenLastCalledWith({ instances: 2, capacityKeys: 1_000 });
  rerender(<CacheLabButton problem={problem} node={cache({ ...onParams.mock.calls[0][0], hitRate: 0.5 })} board="b" onParams={onParams} />);
  expect(screen.queryByText("measured")).toBeNull();
});

it("says so plainly when the Worker dies", async () => {
  FakeWorker.dies = true;
  render(<CacheLabButton problem={problem} node={cache({})} board="b" onParams={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Run it for real" }));
  fireEvent.click(screen.getByRole("button", { name: "Run it" }));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/stopped the lab/), { timeout: 3000 });
});
