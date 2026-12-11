// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { traceCache } from "@/src/labs/cache";
import type { CacheReply, CacheRequest } from "@/src/labs/cache.worker";
import { LabsIndex } from "./LabsIndex";

class FakeWorker {
  onmessage: ((e: MessageEvent<CacheReply>) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(m: CacheRequest | { type: string }) {
    if (!("runs" in m)) return; // the Postgres lab is not loaded in this test
    const [first, ...rest] = m.runs;
    setTimeout(() => this.onmessage?.({ data: { id: m.id, trace: traceCache(first, m.points), others: rest.map((r) => traceCache(r, 0).result), ms: 1 } } as MessageEvent<CacheReply>));
  }
  terminate() {}
}

beforeEach(() => {
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("solves a cache challenge on the measured count and remembers it", async () => {
  render(<LabsIndex />);
  const cache = within(screen.getByRole("tablist", { name: "Cache lab" }));
  fireEvent.click(cache.getByRole("tab", { name: "Size it for 80%" }));
  expect(screen.getByText(/find a size that really gets 80%/)).toBeTruthy();
  await screen.findByText(/Model|Measured 7\d%/, undefined, { timeout: 3000 });
  expect(screen.queryByText("Solved.")).toBeNull();
  const size = screen.getByLabelText("Exact cache size");
  fireEvent.change(size, { target: { value: "20000" } });
  fireEvent.blur(size);
  await screen.findByText("Solved.", undefined, { timeout: 3000 });
  expect(JSON.parse(localStorage.getItem("labs:solved")!)).toEqual(["size-for-80"]);
  expect(cache.getByRole("tab", { name: /Size it for 80%/ }).textContent).toContain("✓");
});

it("starts the LFU challenge on LFU, so it is not solved before the learner acts", async () => {
  render(<LabsIndex />);
  fireEvent.click(within(screen.getByRole("tablist", { name: "Cache lab" })).getByRole("tab", { name: "When LFU loses" }));
  await screen.findByText(/^Measured \d+% with 10,000 keys and LFU/, undefined, { timeout: 3000 });
  expect(screen.queryByText("Solved.")).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "LRU" }));
  await screen.findByText("Solved.", undefined, { timeout: 3000 });
});

it("opens one lab at a time from its card, and keeps it in the hash", () => {
  render(<LabsIndex />);
  const cards = within(screen.getByRole("navigation", { name: "Labs" }));
  for (const t of ["Caches", "Indexes", "Storage engines", "Queues"]) expect(cards.getByRole("button", { name: new RegExp(`^${t}`) })).toBeTruthy();
  expect(screen.getByRole("region", { name: "Cache lab" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Postgres lab" })).toBeNull();
  fireEvent.click(cards.getByRole("button", { name: /^Indexes/ }));
  expect(screen.getByRole("region", { name: "Postgres lab" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Cache lab" })).toBeNull();
  expect(location.hash).toBe("#indexes");
  expect(cards.getByRole("button", { name: /^Indexes/ }).getAttribute("aria-pressed")).toBe("true");
});

it("opens the queue lab from its card", () => {
  render(<LabsIndex />);
  fireEvent.click(within(screen.getByRole("navigation", { name: "Labs" })).getByRole("button", { name: /^Queues/ }));
  expect(screen.getByRole("heading", { name: "Queues and consumers" })).toBeTruthy();
  expect(screen.queryByRole("region", { name: "Cache lab" })).toBeNull();
});

it("has a Your design card that links to practice boards with Run for real (GH-92)", () => {
  render(<LabsIndex />);
  fireEvent.click(screen.getByRole("button", { name: /Your design/ }));
  const section = screen.getByRole("region", { name: "Your design" });
  const links = within(section).getAllByRole("link").map((a) => a.getAttribute("href"));
  expect(links).toEqual(["/practice/one-database-melts", "/practice/cache-goes-down", "/practice/burst-you-cannot-absorb", "/practice"]);
  expect(section.textContent).toContain("Run for real");
});
