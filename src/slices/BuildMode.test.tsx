// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DesignGraph } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { toView } from "@/src/scenario/view";
import { fmt } from "./BuildMode";
import { buildDoc } from "./doc";

vi.mock("server-only", () => ({}));
// The whiteboard needs a real browser; a stub hands the host whatever board the test sets.
let setBoard: (g: DesignGraph) => void = () => {};
vi.mock("@/src/scenario/BoardScreen", async () => {
  const { useEffect } = await import("react");
  return {
    BoardScreen: ({ port, foldDetails }: { foldDetails: number; port: { onGraph?: (g: DesignGraph, l: (id: string) => string) => void } }) => {
      useEffect(() => { setBoard = (g) => port.onGraph?.(g, (id) => id); }, [port]);
      return <div data-testid="board" data-fold={foldDetails} />;
    },
  };
});
vi.mock("@/src/practice/lab/DesignRun", () => ({ DesignRunButton: () => <button type="button">Run for real</button> }));
const { loadHidden } = await import("@/src/content/hidden");
const { BuildMode } = await import("./BuildMode");
afterEach(cleanup);

const id = "slice.video-streaming.play-position.mid";
const pub = loadScenario(id);
const graph = (rid: string) => pub.referenceSolutions.find((r) => r.id === rid)!.graph;

describe("build mode", () => {
  it("runs the board as versions, with the one before as a ghost", async () => {
    render(<BuildMode doc={buildDoc(pub, loadHidden(id))} scenario={{ ...toView(pub), id: `${id}:build` }} interviewHref="/x" />);
    expect(screen.getByRole("button", { name: "Run the checks" })).toHaveProperty("disabled", true);
    expect(document.querySelector("[data-hint]")!.textContent).toMatch(/arrow tool/);
    act(() => setBoard(graph("one-database")));
    expect(document.querySelector("[data-hint]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Run the checks" }));
    await waitFor(() => expect(screen.getAllByRole("list", { name: "Versions" })[0].textContent).toMatch(/v1/));
    // The results tray can be put away, and a run folds the board's details panel to make room.
    expect(screen.getByTestId("board").getAttribute("data-fold")).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "Hide results" }));
    expect(document.getElementById("results-tray")!.hidden).toBe(true);
    expect(screen.getByRole("button", { name: "Show results" }).getAttribute("aria-expanded")).toBe("false");
    // One row on phones: the status line gives its width to the three buttons.
    expect(document.querySelector("[data-runbar]")!.className).not.toContain("flex-wrap");
    act(() => setBoard(graph("cache-and-log")));
    fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    await waitFor(() => expect(document.getElementById("results-title-phone")?.textContent).toBe("v2 against v1, in grey"));
    expect(document.getElementById("results-tray")!.hidden).toBe(false);
    const versions = screen.getAllByRole("list", { name: "Versions" })[0];
    const items = within(versions).getAllByRole("listitem");
    expect(items[0].textContent).toMatch(/v2.*Held/);
    expect(items[0].textContent).toMatch(/Cache added/);
    expect(items[1].textContent).toMatch(/v1/);
    expect(screen.getByRole("button", { name: "Run for real" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "What about B?" }));
    expect(screen.getByRole("heading", { name: "What about B?" })).toBeTruthy();
    expect(screen.getByText(/never change your grade or your attempt record/)).toBeTruthy();
  }, 60_000);
});

describe("Call it", () => {
  it("is offered once a board holds, and keeps its state while the drawer is put away", async () => {
    const uid = "slice.url-shortener.redirect-storm.mid";
    const u = loadScenario(uid);
    const board = (rid: string) => u.referenceSolutions.find((r) => r.id === rid)!.graph;
    render(<BuildMode doc={buildDoc(u, loadHidden(uid))} scenario={{ ...toView(u), id: `${uid}:build` }} interviewHref="/x" />);
    act(() => setBoard(board("every-read")));
    fireEvent.click(screen.getByRole("button", { name: "Run the checks" }));
    await waitFor(() => expect(screen.getAllByRole("list", { name: "Versions" })[0].textContent).toMatch(/v1/));
    expect(screen.queryByRole("button", { name: "Call it" })).toBeNull();
    act(() => setBoard(board("cache-aside")));
    fireEvent.click(screen.getByRole("button", { name: "Run again" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Call it" }).length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByRole("button", { name: "Call it" })[0]);
    fireEvent.click(screen.getByRole("button", { name: "Smallest fix" }));
    fireEvent.click(screen.getByRole("button", { name: "Start from this board" }));
    fireEvent.click(within(document.getElementById("call-it")!).getByRole("button", { name: "Close" }));
    expect(document.getElementById("call-it")!.hidden).toBe(true);
    const base = board("cache-aside");
    act(() => setBoard({ ...base, nodes: base.nodes.map((n) => (n.id === "db" ? { ...n, params: { shards: 2 } } : n)) }));
    fireEvent.click(screen.getAllByRole("button", { name: "Call it" })[0]);
    expect(screen.getByText("db: shards default to 2")).toBeTruthy();
  }, 60_000);
});

describe("a check's number", () => {
  it("carries its unit, a served rate included", () => {
    expect(fmt("throughput_at_least", 7929.4)).toBe("7,929/s");
    expect(fmt("error_rate_below", 0.0123)).toBe("1.23%");
    expect(fmt("monthly_cost_below", 4000)).toBe("£3,065");
  });
});
