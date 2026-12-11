// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadScenario } from "@/src/content";
import { TOUR_SLICE } from "@/src/home/loop";
import { Tour } from "./Tour";
import { TourLauncher } from "./TourLauncher";
import { STEPS } from "./steps";
import { TOUR_KEY } from "./storage";

// Excalidraw needs a real canvas; the board has its own coverage. Here it is a marker.
vi.mock("./TourBoard", () => ({ default: (p: { showReadBack: boolean; highlight?: string }) => <div data-testid="board" data-readback={String(p.showReadBack)} data-highlight={p.highlight ?? ""} /> }));
vi.mock("next/dynamic", async () => {
  const React = await import("react");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { default: (load: () => Promise<React.ComponentType<any>>) => { const L = React.lazy(() => load().then((C) => ({ default: C }))); return (p: object) => <React.Suspense fallback={null}><L {...p} /></React.Suspense>; } };
});

const s = loadScenario(TOUR_SLICE);
const graph = s.referenceSolutions.find((r) => r.id === "cache-aside")!.graph;
const testCase = s.testCases[0];

function motion(reduce: boolean) {
  window.matchMedia = ((q: string) => ({ matches: reduce && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as never;
}
beforeEach(() => {
  window.localStorage.clear();
  motion(false);
  window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } } as never;
});
afterEach(cleanup);

const next = () => fireEvent.click(screen.getByRole("button", { name: /Next|Lock it and run/ }));

describe("the tour", () => {
  it("advances through five steps, runs for real, and ends on a verdict", async () => {
    render(<Tour graph={graph} testCase={testCase} onClose={() => {}} />);
    expect(screen.getByRole("heading", { name: "Draw" })).toBeTruthy();
    expect(screen.getByTestId("board").dataset.highlight).toBe("cache");
    next();
    expect(screen.getByRole("heading", { name: "What I understood" })).toBeTruthy();
    expect(screen.getByTestId("board").dataset.readback).toBe("true");
    next();
    expect(screen.getByRole("heading", { name: "Call it" })).toBeTruthy();
    expect(screen.getByLabelText("The call").textContent).toContain("×3");
    next();
    expect(screen.getByRole("heading", { name: "Run" })).toBeTruthy();
    await waitFor(() => expect(screen.getByText(/checks hold/)).toBeTruthy());
    next();
    expect(screen.getByRole("heading", { name: "Verdict" })).toBeTruthy();
    expect(screen.getByText(/1 step high/)).toBeTruthy();
    expect(screen.getByText(/First to fail: right/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /own board/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { name: "Run" })).toBeTruthy();
  });

  it("can be skipped at any step, and that is remembered", () => {
    const onClose = vi.fn();
    render(<Tour graph={graph} testCase={testCase} onClose={onClose} />);
    next();
    fireEvent.click(screen.getByRole("button", { name: "Skip the tour" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(window.localStorage.getItem(TOUR_KEY)).toBe("done");
  });

  it("uses no animation under reduced motion", () => {
    motion(true);
    const { container } = render(<Tour graph={graph} testCase={testCase} onClose={() => {}} />);
    expect(container.querySelector(".tour")?.getAttribute("data-motion")).toBe("none");
    expect(STEPS).toHaveLength(5);
  });
});

describe("the launcher", () => {
  it("offers the tour once on a first visit, and stays quiet after a dismissal", async () => {
    const a = render(<TourLauncher graph={graph} testCase={testCase} />);
    await waitFor(() => expect(screen.getByLabelText("Tour offer")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "No thanks" }));
    expect(screen.queryByLabelText("Tour offer")).toBeNull();
    a.unmount();
    render(<TourLauncher graph={graph} testCase={testCase} />);
    await Promise.resolve();
    expect(screen.queryByLabelText("Tour offer")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Take the tour" })).toHaveLength(1); // the button itself stays
  });

  it("opens the tour from the button", async () => {
    render(<TourLauncher graph={graph} testCase={testCase} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Take the tour" })[0]);
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
  });
});
