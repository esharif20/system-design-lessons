// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DesignGraph, TestCase } from "@/src/contracts";
import { DesignRunButton, DesignRunPanel } from "./DesignRun";
import { DesignRunSection } from "./DesignRunCard";
import { LABS } from "./LabsIndex";

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
});
afterEach(cleanup);

const g = DesignGraph.parse({
  version: 1,
  nodes: [
    { id: "c", type: "client", profile: "browser" },
    { id: "app", type: "app_server", profile: "generic", params: { instances: 2 } },
    { id: "cache", type: "cache", profile: "redis", params: { capacityKeys: 2000 } },
    { id: "db", type: "database", profile: "postgres" },
  ],
  edges: [
    { id: "e1", from: "c", to: "app" },
    { id: "e2", from: "app", to: "cache" },
    { id: "e3", from: "app", to: "db", order: 1, missOf: "e2" },
  ],
});
const tc = TestCase.parse({ id: "t", label: "Normal day", seed: 1, load: { rps: 300, durationS: 10, operations: [{ name: "get", share: 0.9, kind: "read" }, { name: "put", share: 0.1, kind: "write" }] } });
const SMALL = { requests: 5000, simMaxRequests: 5000 };
const labelOf = (id: string) => ({ c: "Users", app: "API", cache: "Redis", db: "Postgres" })[id] ?? id;

it("is off until the board has a client wired to something", () => {
  render(<DesignRunButton graph={{ version: 1, nodes: [], edges: [] }} testCases={[tc]} />);
  expect((screen.getByRole("button", { name: "Run for real" }) as HTMLButtonElement).disabled).toBe(true);
  cleanup();
  render(<DesignRunButton graph={g} testCases={[tc]} />);
  expect((screen.getByRole("button", { name: "Run for real" }) as HTMLButtonElement).disabled).toBe(false);
});

it("replays the learner's board and puts the model beside the engines, in plain words", async () => {
  render(<DesignRunPanel size={SMALL} graph={g} testCases={[tc]} traffic={{ keyspace: 100_000, skew: 1 }} labelOf={labelOf} />);
  const table = (await screen.findAllByRole("table", {}, { timeout: 5000 }))[0];
  expect(document.querySelector("[data-design-replay]")).toBeTruthy();
  expect(document.querySelector("[data-verdict]")!.textContent).toMatch(/^Doesn't holdAPI: 300 requests a second arrive and it can serve 200\./);
  expect(table.textContent).toMatch(/It answers \d+% of reads, not the 90% the model assumes, so \d\.\d× as many reads reach Postgres/);
  // Postgres is as the model has it, so it is folded away.
  expect(table.textContent).not.toMatch(/Postgres\d/);
  expect(screen.getByText("1 other as expected")).toBeTruthy();
});

it("shows whole fault names and a table that stacks on phones", async () => {
  render(<DesignRunPanel size={SMALL} graph={g} testCases={[tc]} labelOf={labelOf} />);
  for (const r of screen.getAllByRole("radio")) expect(r.className).not.toContain("truncate");
  const table = (await screen.findAllByRole("table", {}, { timeout: 5000 }))[0];
  expect(table.className).not.toContain("min-w");
  // Each stacked value names its column, since the header row is hidden there.
  const cells = within(table).getAllByRole("cell").slice(0, 2);
  expect(cells.map((c) => c.firstElementChild?.textContent)).toEqual(["Model assumed", "Replay measured"]);
});

it("runs again with a fault and shows the after state", async () => {
  render(<DesignRunPanel size={SMALL} graph={g} testCases={[tc]} labelOf={labelOf} />);
  await screen.findAllByRole("table", {}, { timeout: 5000 });
  fireEvent.click(screen.getByRole("radio", { name: /Slow Postgres/ }));
  expect((await screen.findAllByText(/10× slower from 1\.5 s to 10 s: Postgres/, {}, { timeout: 5000 })).length).toBeGreaterThan(0);
  expect(document.querySelector("[data-event]")).toBeTruthy();
});

it("offers the scenario's own Break it probes as faults, played on the learner's board", async () => {
  const { loadScenario } = await import("@/src/content");
  const { toView } = await import("@/src/scenario/view");
  const s = toView(loadScenario("ddia-1e.1.home-timeline"));
  const graph = s.references.find((r) => r.id === "hybrid")!.graph;
  render(<DesignRunPanel size={SMALL} graph={graph} testCases={[s.testCases[0]]} probes={s.probes} />);
  await screen.findAllByRole("table", {}, { timeout: 8000 });
  fireEvent.click(screen.getByRole("radio", { name: /Kill the cache/ }));
  expect((await screen.findAllByText(/^Down from 9 s to 60 s: /, {}, { timeout: 8000 })).length).toBeGreaterThan(0);
});

it("says what the board left out of the run and takes the learner to each one", async () => {
  const shown: string[] = [];
  render(<DesignRunPanel size={SMALL} graph={g} testCases={[tc]} labelOf={labelOf} leftOut={[{ elementId: "box", label: 'box "Redis"', why: "drawn, not a component from the palette" }, { elementId: "loose", label: "an arrow", why: "not attached to a component at both ends" }]} onShowElement={(id) => shown.push(id)} />);
  expect(screen.getByText("2 drawn things are not in this run")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: 'box "Redis"' }));
  expect(shown).toEqual(["box"]);
  await screen.findAllByRole("table", {}, { timeout: 5000 });
});

it("keeps the panel inside its dialog: columns shrink and long load names wrap", async () => {
  render(<DesignRunPanel size={SMALL} graph={g} testCases={[tc, { ...tc, id: "u", label: "21:00 in one minute: saves climb to the peak, and starts jump tenfold" }]} labelOf={labelOf} />);
  expect(document.querySelector("[data-design-run]")!.className).toContain("grid-cols-[minmax(0,1fr)]");
  for (const r of screen.getAllByRole("radio")) expect(r.className).not.toContain("truncate");
  await screen.findAllByRole("table", {}, { timeout: 5000 });
  expect(document.querySelector("[data-design-replay]")!.className).toContain("min-w-0");
});

it("names boxes and operations as the person knows them", async () => {
  const bare = { ...g, nodes: g.nodes.map((n) => (n.type === "cache" ? { ...n, params: {} } : n)) };
  const named = { ...tc, load: { ...tc.load, operations: [{ name: "read_item", share: 0.9, kind: "read" as const }, { name: "save_position", share: 0.1, kind: "write" as const }] } };
  render(<DesignRunPanel size={SMALL} graph={bare} testCases={[named]} labelOf={labelOf} />);
  await screen.findAllByRole("table", {}, { timeout: 5000 });
  const text = document.querySelector("[data-design-run]")!.textContent!;
  expect(text).toContain("Redis: the problem doesn't say how its keys are read");
  expect(text).not.toContain("save_position");
});

it("never says the whole design runs on real engines", async () => {
  render(<DesignRunPanel size={SMALL} graph={g} testCases={[tc]} labelOf={labelOf} />);
  await screen.findAllByRole("table", {}, { timeout: 5000 });
  expect(screen.getByRole("heading", { name: "Replay your design: real cache and queue code, the rest counted" })).toBeTruthy();
  expect(document.body.innerHTML).not.toMatch(/real engines/i);
  cleanup();
  render(<DesignRunSection />);
  expect(document.body.textContent).not.toMatch(/real engines|gets its engine/i);
  expect(LABS.find((l) => l.id === "design")!.learn).not.toMatch(/real engines/i);
});

it("shows the bill of the load it ran where the problem has a budget, and the same one with a fault", async () => {
  const costed = TestCase.parse({ ...tc, invariants: [{ id: "cost", kind: "monthly_cost_below", usd: 1305 }] });
  const { unmount } = render(<DesignRunPanel size={SMALL} graph={g} testCases={[tc]} labelOf={labelOf} />);
  await screen.findAllByRole("table", {}, { timeout: 5000 });
  expect(screen.queryByLabelText("Monthly bill")).toBeNull();
  unmount();
  render(<DesignRunPanel size={SMALL} graph={g} testCases={[costed]} labelOf={labelOf} />);
  const bill = () => document.querySelector("[data-bill]")?.textContent;
  await screen.findByLabelText("Monthly bill", {}, { timeout: 5000 });
  const before = bill();
  expect(before).toMatch(/^Monthly bill: £\d+(\.\d\d)? of a budget of £1,000/);
  fireEvent.click(screen.getAllByRole("radio").at(-1)!);
  await vi.waitFor(() => expect(document.querySelector("[aria-busy=true]")).toBeNull(), { timeout: 5000 });
  expect(bill()).toBe(before);
});
