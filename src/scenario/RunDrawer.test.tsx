// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadScenario } from "@/src/content";
import { graphToElements } from "@/src/whiteboard/palette";
import { boardToGraph, type BoardElement } from "./board";
import { BoardScreen } from "./BoardScreen";
import { RunDrawer } from "./RunDrawer";
import { toView } from "./view";
import type { WhiteboardProps } from "./Whiteboard";

// The Break it replay draws with the scene kit, which measures its stage.
beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
});

const scenario = loadScenario("ddia-1e.1.home-timeline");
const design = scenario.referenceSolutions.find((r) => r.id === "hybrid")!.graph;
// A correct design with one empty box drawn beside it.
// Skeleton arrows name their ends; the real board turns those into bindings.
const bound = graphToElements(design).map((e) => (e.type === "arrow" ? { ...e, startBinding: { elementId: (e.start as { id: string }).id }, endBinding: { elementId: (e.end as { id: string }).id } } : e));
const drawn = [...bound, { id: "blank", type: "rectangle", x: 0, y: 0, width: 80, height: 40 }] as unknown as BoardElement[];

vi.mock("./WhiteboardLoader", () => ({
  WhiteboardLoader: ({ onGraph }: WhiteboardProps) => {
    useEffect(() => { const { graph, warnings } = boardToGraph(drawn); onGraph(graph, warnings, drawn); }, [onGraph]);
    return <div />;
  },
}));
vi.mock("./simClient", async () => {
  const { analyse, simulate } = await import("@/src/sim");
  return { createSimClient: () => ({ run: async (r: { kind: string; graph: Parameters<typeof analyse>[0]; testCase: Parameters<typeof analyse>[1] }) => (r.kind === "simulate" ? simulate(r.graph, r.testCase, { maxRequests: 5000 }) : analyse(r.graph, r.testCase)), dispose() {} }) };
});

afterEach(cleanup);
// The first run of a design asks for two guesses (GH-58); these tests skip them.
const runSkipping = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Run my design" }));
  fireEvent.click(await screen.findByRole("button", { name: "Skip" }));
};

it("names a blank box on the Run screen", async () => {
  window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  const port = { api: {} as never, sessionId: null, ensureSession: async () => "s", estimates: {}, submitted: false, onSubmitted: () => {} };
  window.localStorage.clear();
  render(<BoardScreen scenario={toView(scenario)} step="run" port={port} />);
  await runSkipping();
  const ignored = await screen.findByLabelText("Ignored on your board");
  expect(ignored.textContent).toContain("Ignored a rectangle that is not a component (doodle)");
});

it("folds the results away to one verdict line, remembers that, and opens again on a run", async () => {
  window.localStorage.clear();
  const graph = boardToGraph(drawn).graph;
  const drawer = () => render(<RunDrawer scenario={toView(scenario)} graph={graph} onBottleneck={() => {}} />);
  const body = () => document.getElementById("run-results-body")!;
  const toggle = () => screen.getByRole("button", { name: /(Hide|Show) results/ });
  drawer();
  await runSkipping();
  await screen.findByRole("list", { name: "Test case checks" });
  const verdicts = () => screen.queryAllByText(/^(Passed|Failed|Not passed):/);
  expect(verdicts()).toHaveLength(1);

  fireEvent.click(toggle());
  expect(toggle().getAttribute("aria-expanded")).toBe("false");
  expect(body().hidden).toBe(true);
  expect(verdicts().filter((v) => !body().contains(v))).toHaveLength(1);

  cleanup();
  drawer();
  expect(body().hidden).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Run my design" }));
  expect(toggle().getAttribute("aria-expanded")).toBe("true");
  expect(body().hidden).toBe(false);
});

it("offers Break it once the design has run, against the graph that ran", async () => {
  window.localStorage.clear();
  const graph = boardToGraph(drawn).graph;
  render(<RunDrawer scenario={toView(scenario)} graph={graph} onBottleneck={() => {}} />);
  expect(screen.queryByRole("heading", { name: "Break it" })).toBeNull();
  await runSkipping();
  await screen.findByRole("heading", { name: "Break it" });
  fireEvent.click(screen.getByRole("button", { name: /Cold cache/ }));
  fireEvent.click(await screen.findByRole("button", { name: "Skip" }));
  expect(await screen.findByRole("table", { name: /Cold cache/ })).toBeTruthy();
});

it("asks for two guesses before a design's first run, compares them after, and asks why on a big miss", async () => {
  window.localStorage.clear();
  const graph = boardToGraph(drawn).graph;
  render(<RunDrawer scenario={toView(scenario)} graph={graph} onBottleneck={() => {}} labelOf={(id) => `[${id}]`} />);
  fireEvent.click(screen.getByRole("button", { name: "Run my design" }));
  expect((screen.getByRole("button", { name: "Run my design" }) as HTMLButtonElement).disabled).toBe(true);
  const form = screen.getByRole("form", { name: /two quick guesses/ });
  expect(within(form).getByText(/p99 for home timeline/)).toBeTruthy();
  fireEvent.click(within(form).getByRole("button", { name: /strain first/ }));
  expect(within(form).queryByRole("option", { name: /client/ })).toBeNull();
  fireEvent.click(within(form).getByRole("option", { name: "[lb]" }));
  fireEvent.change(within(form).getByRole("slider"), { target: { value: "1" } }); // 10 s: far off
  fireEvent.click(within(form).getByRole("button", { name: "Run with my guess" }));
  const row = await screen.findByRole("group", { name: "Your guess against the run" });
  expect(row.textContent).toMatch(/You guessed 10 s for home timeline p99; it was \d+ ms\./);
  const why = within(row).getByRole("textbox", { name: "Why was it different?" });
  fireEvent.change(why, { target: { value: "I thought the balancer queued." } });
  fireEvent.blur(why);
  const stored = JSON.parse(window.localStorage.getItem(`sdm:predictions:${scenario.id}`)!);
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({ skipped: false, guess: { nodeId: "lb", p99Ms: 10000 }, why: "I thought the balancer queued.", testCaseId: "steady-peak" });

  // Same design again: no question.
  fireEvent.click(screen.getByRole("button", { name: "Run my design" }));
  expect(screen.queryByRole("form", { name: /two quick guesses/ })).toBeNull();
});

it("asks the same guesses before a probe and shows them inside its result", async () => {
  window.localStorage.clear();
  const graph = boardToGraph(drawn).graph;
  render(<RunDrawer scenario={toView(scenario)} graph={graph} onBottleneck={() => {}} />);
  await runSkipping();
  fireEvent.click(await screen.findByRole("button", { name: /Kill the cache/ }));
  const form = await screen.findByRole("form", { name: /Before "Kill the cache"/ });
  expect((screen.getByRole("button", { name: /Cold cache/ }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(within(form).getByRole("button", { name: /strain first/ }));
  fireEvent.click(within(form).getByRole("option", { name: "cache" }));
  fireEvent.click(within(form).getByRole("button", { name: "Run with my guess" }));
  const table = await screen.findByRole("table", { name: /Kill the cache/ });
  expect(within(table.closest("details")!).getByRole("group", { name: "Your guess against the run" })).toBeTruthy();
  const stored = JSON.parse(window.localStorage.getItem(`sdm:predictions:${scenario.id}`)!);
  expect(stored.map((p: { probeId?: string; skipped: boolean }) => [p.probeId ?? null, p.skipped])).toEqual([[null, true], ["cache-down", false]]);
});


it("puts Run for real beside Run my design (GH-92)", () => {
  const graph = boardToGraph(drawn).graph;
  render(<RunDrawer scenario={toView(scenario)} graph={graph} onBottleneck={() => {}} />);
  const real = screen.getByRole("button", { name: "Run for real" });
  expect(real.previousElementSibling?.textContent).toBe("Run my design");
});

it("shows the timeline for a scheduled case, with the last run of that case as a ghost", async () => {
  window.localStorage.clear();
  const graph = boardToGraph(drawn).graph;
  const view = toView(scenario);
  const pushFirst = { ...view, testCases: [...view.testCases].sort((a, b) => Number(b.id === "push-lands") - Number(a.id === "push-lands")) };
  render(<RunDrawer scenario={pushFirst} graph={graph} onBottleneck={() => {}} />);
  await runSkipping();
  const timeline = await screen.findByRole("region", { name: "Timeline" });
  expect(within(timeline).getByTestId("timeline-clock").textContent).toMatch(/^19:/);
  expect(within(timeline).getByText("push lands")).toBeTruthy();
  expect(within(timeline).getAllByTestId("target-line").length).toBeGreaterThanOrEqual(2);
  expect(within(timeline).queryByTestId("ghost")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Run my design" }));
  expect((await screen.findAllByTestId("ghost")).length).toBeGreaterThan(0);
});

it("shows no timeline for a steady case", async () => {
  window.localStorage.clear();
  render(<RunDrawer scenario={toView(scenario)} graph={boardToGraph(drawn).graph} onBottleneck={() => {}} />);
  await runSkipping();
  await screen.findByText(/Rankings between designs/);
  expect(screen.queryByRole("region", { name: "Timeline" })).toBeNull();
});
