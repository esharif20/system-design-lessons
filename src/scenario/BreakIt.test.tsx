// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadScenario } from "@/src/content";
import { monteCarlo } from "@/src/sim";
import { BreakIt } from "./BreakIt";
import { toView } from "./view";

// The Break it replay draws with the scene kit, which measures its stage.
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
});

afterEach(cleanup);
const scenario = toView(loadScenario("ddia-1e.1.home-timeline"));
const tc = scenario.testCases[0];
const OPTS = { runs: 4, maxRequests: 2000, seed: 1 };
const graphOf = (id: string) => scenario.references.find((r) => r.id === id)!.graph;

it("enables only the probes whose targets are on the board, and says why the others are off", () => {
  const g = graphOf("fanout-on-read"); // no cache
  render(<BreakIt probes={scenario.probes} graph={g} testCase={tc} before={monteCarlo(g, tc, OPTS)} run={async () => { throw new Error("not run"); }} />);
  const kill = screen.getByRole("button", { name: /Kill the cache/ });
  expect((kill as HTMLButtonElement).disabled).toBe(true);
  expect(kill.textContent).toContain("No cache on your board");
  expect((screen.getByRole("button", { name: /Slow the database/ }) as HTMLButtonElement).disabled).toBe(false);
  expect((screen.getByRole("button", { name: /Three times the load/ }) as HTMLButtonElement).disabled).toBe(false);
});

it("reruns the design with the probe and shows before, after, what happened and the lesson", async () => {
  // The hybrid design with its database sized only for cache misses: with the cache down, reads fall
  // back to the database (GH-66), which cannot carry them, so a check breaks.
  const hybrid = graphOf("hybrid");
  const g = { ...hybrid, nodes: hybrid.nodes.map((n) => (n.type === "database" ? { ...n, params: { shards: 2, concurrency: 1, serviceMs: 1.5 } } : n)) };
  const run = vi.fn(async (graph: typeof g, t: typeof tc) => monteCarlo(graph, t, OPTS));
  render(<BreakIt probes={scenario.probes} graph={g} testCase={tc} before={monteCarlo(g, tc, OPTS)} run={run} labelOf={(id) => `[${id}]`} />);
  fireEvent.click(screen.getByRole("button", { name: /Kill the cache/ }));
  const table = await screen.findByRole("table");
  expect(run).toHaveBeenCalledTimes(1);
  expect(run.mock.calls[0][1].failures.some((f) => f.nodeType === "cache" && f.kind === "down")).toBe(true);
  const result = table.closest("details")!;
  expect(result.open).toBe(true);
  expect(within(result).getByText(/^With \[cache\] down, \[db\] went from \d+% to \d+% busy/)).toBeTruthy();
  const busiestAfter = within(result).getByRole("rowheader", { name: "Busiest part" }).parentElement!.lastElementChild!;
  expect(busiestAfter.textContent).not.toContain("[cache]");
  expect(within(result).getByRole("list", { name: "Checks that changed" }).textContent).toContain("passed before, fails now");
  expect(result.textContent).toContain("single point of failure");
  expect(result.textContent).toContain("DDIA 1e, ch. 1, Reliability");
  expect(result.textContent).not.toMatch(/p\.\s?\d|page/i);
});

it("lets a predict step cancel a probe run", async () => {
  const g = graphOf("hybrid");
  const run = vi.fn();
  render(<BreakIt probes={scenario.probes} graph={g} testCase={tc} before={monteCarlo(g, tc, OPTS)} run={run} beforeRun={async () => false} />);
  fireEvent.click(screen.getByRole("button", { name: /Three times the load/ }));
  await Promise.resolve();
  expect(run).not.toHaveBeenCalled();
});

it("turns a probe off on a test case that already breaks the same thing, and says so", () => {
  const g = graphOf("hybrid");
  const spike = scenario.testCases.find((t) => t.id === "news-spike")!;
  render(<BreakIt probes={scenario.probes} graph={g} testCase={spike} before={monteCarlo(g, spike, OPTS)} run={async () => { throw new Error("not run"); }} />);
  const burst = screen.getByRole("button", { name: /Three times the load/ }) as HTMLButtonElement;
  expect(burst.disabled).toBe(true);
  expect(burst.textContent).toContain("This test case already has a load spike");
  expect((screen.getByRole("button", { name: /Kill the cache/ }) as HTMLButtonElement).disabled).toBe(false);
});

it("plays the probe on the learner's own design, above the table; reduced motion shows the after state", async () => {
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
  const g = graphOf("hybrid");
  render(<BreakIt probes={scenario.probes} graph={g} testCase={tc} before={monteCarlo(g, tc, OPTS)} run={async (graph, t) => monteCarlo(graph, t, OPTS)} labelOf={(id) => `[${id}]`} />);
  fireEvent.click(screen.getByRole("button", { name: /Kill the cache/ }));
  const table = await screen.findByRole("table");
  const replay = table.closest("details")!.querySelector("[data-break-replay]")!;
  expect(replay).toBeTruthy();
  expect(replay.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(within(replay as HTMLElement).getByText("After: Kill the cache")).toBeTruthy();
  expect((within(replay as HTMLElement).getByRole("slider", { name: "Replay position" }) as HTMLInputElement).value).toBe("100");
  expect(within(replay as HTMLElement).getByRole("group", { name: "Replay speed" })).toBeTruthy();
});
