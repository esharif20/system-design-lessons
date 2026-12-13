// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataModel } from "@/src/contracts/scenario";
import { modelOf, scenario } from "@/src/review/__fixtures__/modelScenario";
import { modelToElements } from "@/src/whiteboard/palette";
import { ScenarioApiError, type ScenarioApi } from "./api";
import { boardToGraph, type BoardElement } from "./board";
import { BoardScreen } from "./BoardScreen";
import { PANELS_KEY } from "./panels";
import { save } from "./persist";
import { toView } from "./view";
import type { WhiteboardProps } from "./Whiteboard";

// A board someone has drawn: the database and its cards, as the real board would report them.
const drawn = modelToElements(scenario.referenceSolutions[0].graph, DataModel.parse(modelOf("copied"))) as unknown as BoardElement[];
vi.mock("./WhiteboardLoader", () => ({
  WhiteboardLoader: ({ onGraph, onHandle, onSelect }: WhiteboardProps) => {
    useEffect(() => { onGraph(boardToGraph(drawn).graph, [], drawn); }, [onGraph]);
    useEffect(() => { onHandle(view as never); }, [onHandle]);
    return <button type="button" onClick={() => onSelect({ elementId: "el_db", kind: "node", sdmId: "db" })}>Pick the database</button>;
  },
}));

const view = { overview: vi.fn(), keepClear: vi.fn() };

vi.mock("./simClient", () => ({ createSimClient: () => ({ run: vi.fn(), dispose() {} }) }));

beforeEach(() => {
  window.localStorage.clear();
  window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

const board = (submit = vi.fn().mockResolvedValue({ submitted: true })) => (
  <BoardScreen scenario={toView(scenario)} step="reason" port={{ api: { submit } as unknown as ScenarioApi, sessionId: "s1", ensureSession: async () => "s1", estimates: {}, submitted: false, onSubmitted: () => {} }} />
);

describe("data-model board", () => {
  it("shows live counts and submits the model drawn on the board", async () => {
    const submit = vi.fn().mockResolvedValue({ submitted: true });
    render(board(submit));
    await screen.findByRole("table", { name: /Counts per operation/ });
    fireEvent.click(screen.getByRole("button", { name: "Submit my design" }));
    await waitFor(() => expect(submit).toHaveBeenCalled());
    expect(DataModel.parse(submit.mock.calls[0][0].dataModel)).toEqual(DataModel.parse(modelOf("copied")));
  });
});

describe("side panels", () => {
  it("fold away by button and stay folded next time", () => {
    const first = render(board());
    const hide = screen.getByRole("button", { name: "Hide component bar" });
    expect(hide.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(hide);
    expect(screen.getByRole("button", { name: "Show component bar" }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("searchbox")).toBeNull(); // the icon rail keeps every part, without search
    expect(screen.getByRole("button", { name: "Database" }).getAttribute("title")).toBe("Database");
    expect(JSON.parse(window.localStorage.getItem(PANELS_KEY)!)).toEqual({ palette: true, inspector: false });
    first.unmount();
    render(board());
    expect(screen.getByRole("button", { name: "Show component bar" })).toBeTruthy();
  });

  it("keeps the details panel open on Reason, where Submit lives, even when it was folded", () => {
    window.localStorage.setItem(PANELS_KEY, JSON.stringify({ palette: false, inspector: true }));
    const { rerender } = render(board());
    expect(screen.getByRole("button", { name: "Show details panel" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show details panel" }));
    expect(screen.getByRole("button", { name: "Submit my design" })).toBeTruthy();
    rerender(board());
    expect(JSON.parse(window.localStorage.getItem(PANELS_KEY)!).inspector).toBe(false);
  });
});

describe("a compact board keeps the design in view", () => {
  const compact = (refit = 0) => (
    <BoardScreen compact refit={refit} scenario={toView(scenario)} step="draw" port={{ api: {} as ScenarioApi, sessionId: null, ensureSession: async () => "s1", estimates: {}, submitted: false, onSubmitted: () => {} }} />
  );
  const screenIs = (wide: boolean) => { window.matchMedia = ((q: string) => ({ matches: wide, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia; };
  beforeEach(() => {
    view.overview.mockClear();
    view.keepClear.mockClear();
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
  });
  afterEach(() => vi.restoreAllMocks());

  it("pans a picked box clear of the details panel it opens", async () => {
    render(compact());
    fireEvent.click(screen.getByRole("button", { name: "Pick the database" }));
    await waitFor(() => expect(view.keepClear).toHaveBeenCalledWith("el_db", 320));
    expect(view.overview).not.toHaveBeenCalled(); // the zoom the person chose stays
  });
  it("fits the design again when the window changes size, and only on a compact board", async () => {
    render(compact());
    fireEvent(window, new Event("resize"));
    await waitFor(() => expect(view.overview).toHaveBeenCalledWith(0.4));
    cleanup();
    window.localStorage.clear(); // a saved board is fitted as it opens; this is about the resize
    view.overview.mockClear();
    render(board());
    fireEvent(window, new Event("resize"));
    await new Promise((r) => setTimeout(r, 300));
    expect(view.overview).not.toHaveBeenCalled();
  });
  it("fits the whole design on a phone, however small", async () => {
    screenIs(false);
    const { rerender } = render(compact());
    rerender(compact(1));
    await waitFor(() => expect(view.overview).toHaveBeenCalledWith(undefined));
  });
});

describe("the room a board has (GH-117)", () => {
  // jsdom has no layout, so the test says how wide things are and when that changes.
  let sized: (() => void)[] = [];
  let width = 0;
  beforeEach(() => {
    sized = [];
    view.overview.mockClear();
    vi.stubGlobal("ResizeObserver", class {
      constructor(private cb: (e: { contentRect: { width: number } }[]) => void) {}
      observe() { const tell = () => this.cb([{ contentRect: { width } }]); sized.push(tell); tell(); }
      disconnect() {}
    });
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => width);
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  const build = <BoardScreen compact scenario={toView(scenario)} step="draw" port={{ api: {} as ScenarioApi, sessionId: null, ensureSession: async () => "s1", estimates: {}, submitted: false, onSubmitted: () => {} }} />;
  const resize = (w: number) => act(() => { width = w; sized.forEach((f) => f()); });

  it("fits a saved board the first time its tab is opened, and not on later visits", async () => {
    save(window.localStorage, scenario.id, { elements: drawn as unknown[] });
    width = 0;
    render(build);
    await new Promise((r) => setTimeout(r, 200));
    expect(view.overview).not.toHaveBeenCalled(); // behind another tab
    resize(390);
    await waitFor(() => expect(view.overview).toHaveBeenCalledTimes(1));
    resize(0);
    resize(390);
    await new Promise((r) => setTimeout(r, 200));
    expect(view.overview).toHaveBeenCalledTimes(1); // the view the person left is kept
  });

  it("opens the details over build mode's board, and Escape puts them away (GH-121)", () => {
    width = 1400;
    render(build);
    resize(1400);
    const open = screen.getByRole("button", { name: "Show details panel" });
    fireEvent.click(open);
    expect(document.getElementById("inspector")!.className).toContain("absolute");
    fireEvent.keyDown(open, { key: "Escape" });
    expect(document.getElementById("inspector")!.hidden).toBe(true);
  });

  it("puts the details away to open the full component bar when there is no room for both", () => {
    width = 1100;
    render(board());
    expect(screen.queryByRole("searchbox")).toBeNull(); // the bar is on its rail beside the details
    fireEvent.click(screen.getByRole("button", { name: "Show component bar" }));
    expect(screen.getByRole("searchbox")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show details panel" })).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem(PANELS_KEY)!)).toEqual({ palette: false, inspector: false }); // what they asked for, not what fitted
  });
});

describe("signed in, not the owner", () => {
  it("submits to the reference designs, with a plain note and no AI grade", async () => {
    const refused = () => Promise.reject(new ScenarioApiError("owner_only", "AI review is open to the site owner only for now.", 403));
    const reveal = vi.fn().mockResolvedValue({ references: scenario.referenceSolutions });
    const api = { reveal, grade: vi.fn() } as unknown as ScenarioApi;
    const onSubmitted = vi.fn();
    const view = toView(scenario);
    const port = { api, sessionId: null, ensureSession: refused, estimates: {}, submitted: false, onSubmitted };
    const { rerender } = render(<BoardScreen scenario={view} step="reason" port={port} />);
    fireEvent.click(screen.getByRole("button", { name: "Submit my design" }));
    await waitFor(() => expect(onSubmitted).toHaveBeenCalledWith(null));
    expect(screen.queryByText("Something went wrong")).toBeNull();

    rerender(<BoardScreen scenario={view} step="reveal" port={{ ...port, submitted: true }} />);
    expect(screen.getByText("AI review is open to the site owner only for now")).toBeTruthy();
    await screen.findByText("Open the reference");
    expect(reveal).toHaveBeenCalledWith(scenario.id, undefined);

    rerender(<BoardScreen scenario={view} step="review" port={{ ...port, submitted: true }} />);
    expect(screen.getByText("AI review is open to the site owner only for now")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sign in with GitHub" })).toBeNull();
    expect(api.grade).not.toHaveBeenCalled();
  });
});
