// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { loadScenario } from "@/src/content";
import { graphToElements } from "@/src/whiteboard/palette";
import { boardToGraph, type BoardElement } from "./board";
import { BoardScreen } from "./BoardScreen";
import { RunDrawer } from "./RunDrawer";
import { toView } from "./view";
import type { WhiteboardProps } from "./Whiteboard";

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
  const { analyse } = await import("@/src/sim");
  return { createSimClient: () => ({ run: async (r: { graph: Parameters<typeof analyse>[0]; testCase: Parameters<typeof analyse>[1] }) => analyse(r.graph, r.testCase), dispose() {} }) };
});

afterEach(cleanup);

it("names a blank box on the Run screen", async () => {
  window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  const port = { api: {} as never, sessionId: null, ensureSession: async () => "s", estimates: {}, submitted: false, onSubmitted: () => {} };
  render(<BoardScreen scenario={toView(scenario)} step="run" port={port} />);
  fireEvent.click(screen.getByRole("button", { name: "Run my design" }));
  const problems = await screen.findByLabelText("Problems on your board");
  expect(problems.textContent).toContain("Ignored a rectangle that is not a component (doodle).");
});

it("folds the results away to one verdict line, remembers that, and opens again on a run", async () => {
  window.localStorage.clear();
  const graph = boardToGraph(drawn).graph;
  const drawer = () => render(<RunDrawer scenario={toView(scenario)} graph={graph} onBottleneck={() => {}} />);
  const body = () => document.getElementById("run-results-body")!;
  const toggle = () => screen.getByRole("button", { name: /(Hide|Show) results/ });
  drawer();
  fireEvent.click(screen.getByRole("button", { name: "Run my design" }));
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
  const graph = boardToGraph(drawn).graph;
  render(<RunDrawer scenario={toView(scenario)} graph={graph} onBottleneck={() => {}} />);
  expect(screen.queryByRole("heading", { name: "Break it" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Run my design" }));
  await screen.findByRole("heading", { name: "Break it" });
  fireEvent.click(screen.getByRole("button", { name: /Cold cache/ }));
  expect(await screen.findByRole("table", { name: /Cold cache/ })).toBeTruthy();
});
