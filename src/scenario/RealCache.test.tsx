// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadScenario } from "@/src/content";
import { monteCarlo } from "@/src/sim";
import { RealCache } from "./RealCache";
import { toView } from "./view";

const start = vi.fn();
let cacheState: { status: string } = { status: "idle" };
let cacheRun: unknown = null;
vi.mock("@/src/practice/lab/useCacheRun", () => ({ useCacheRun: () => ({ state: cacheState, run: cacheRun, start }) }));

const scenario = toView(loadScenario("ddia-1e.1.home-timeline"));
const tc = scenario.testCases[0];
const OPTS = { runs: 4, maxRequests: 2000, seed: 1 };
const graphOf = (id: string) => scenario.references.find((r) => r.id === id)!.graph;
const lab = { cache: { keyspace: 50_000, skew: 1 } };

beforeEach(() => { start.mockReset(); cacheState = { status: "idle" }; cacheRun = null; });
afterEach(cleanup);

const mount = (g = graphOf("hybrid"), l: { cache?: typeof lab.cache } = lab) => {
  const rerun = vi.fn(async (gr: typeof g, t: typeof tc) => monteCarlo(gr, t, OPTS));
  const mine = monteCarlo(g, tc, OPTS);
  const el = <RealCache lab={l} graph={g} mine={mine} testCase={tc} rerun={rerun} />;
  return { ...render(el), rerun, el, g };
};

it("is hidden without a cache node or without lab traffic", () => {
  mount(graphOf("fanout-on-read"));
  expect(screen.queryByRole("switch")).toBeNull();
  cleanup();
  mount(graphOf("hybrid"), {});
  expect(screen.queryByRole("switch")).toBeNull();
});

it("shows the toggle with the modelled rate and runs nothing until pressed", () => {
  const { rerun } = mount();
  expect(screen.getByRole("switch")).toBeTruthy();
  expect(screen.getByText(/Model assumes \d+%\. Run the real algorithm with your cache size\./)).toBeTruthy();
  expect(start).not.toHaveBeenCalled();
  expect(rerun).not.toHaveBeenCalled();
});

it("runs the cache lab on the scenario's traffic, then re-runs with the measured rate and shows both", async () => {
  const mount2 = mount();
  const { rerun, el, g } = mount2;
  const node = g.nodes.find((n) => n.type === "cache")!;
  fireEvent.click(screen.getByRole("switch"));
  expect(start).toHaveBeenCalledTimes(1);
  const input = start.mock.calls[0][0][0];
  expect(input).toMatchObject({ keyspace: 50_000, skew: 1 });
  expect(input.capacity).toBe(Math.min((node.params as { capacityKeys?: number } | undefined)?.capacityKeys ?? 5000, 50_000));
  expect(rerun).not.toHaveBeenCalled();

  const { rerender } = mount2;
  cacheState = { status: "done" };
  cacheRun = { trace: { result: { hitRate: 0.7399 } }, input, others: [], ms: 1 };
  rerender(<RealCache {...el.props} />);
  await waitFor(() => expect(rerun).toHaveBeenCalled());
  const patched = rerun.mock.calls[0][0];
  expect(patched.nodes.find((n) => n.id === node.id)!.params).toMatchObject({ hitRate: 0.74 });
  expect(rerun.mock.calls[0][1]).toBe(tc);
  const measured = await screen.findByRole("group", { name: "Measured (74%)" });
  expect(within(measured).getByText("measured")).toBeTruthy();
  expect(screen.getByRole("group", { name: /^Modelled \(\d+%\)$/ })).toBeTruthy();
  expect(within(measured).getByText("p99")).toBeTruthy();
});

it("says so when the design has more than one cache", () => {
  const g = graphOf("hybrid");
  const c = g.nodes.find((n) => n.type === "cache")!;
  mount({ ...g, nodes: [...g.nodes, { ...c, id: "cache2" }] });
  expect(screen.getByText(/2 caches; this uses the first/)).toBeTruthy();
});
