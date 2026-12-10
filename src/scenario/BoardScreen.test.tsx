// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataModel } from "@/src/contracts/scenario";
import { modelOf, scenario } from "@/src/review/__fixtures__/modelScenario";
import { modelToElements } from "@/src/whiteboard/palette";
import { ScenarioApiError, type ScenarioApi } from "./api";
import { boardToGraph, type BoardElement } from "./board";
import { BoardScreen } from "./BoardScreen";
import { PANELS_KEY } from "./panels";
import { toView } from "./view";
import type { WhiteboardProps } from "./Whiteboard";

// A board someone has drawn: the database and its cards, as the real board would report them.
const drawn = modelToElements(scenario.referenceSolutions[0].graph, DataModel.parse(modelOf("copied"))) as unknown as BoardElement[];
vi.mock("./WhiteboardLoader", () => ({
  WhiteboardLoader: ({ onGraph }: WhiteboardProps) => {
    useEffect(() => { onGraph(boardToGraph(drawn).graph, [], drawn); }, [onGraph]);
    return <div />;
  },
}));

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
    await screen.findByText("Open side by side with your board");
    expect(reveal).toHaveBeenCalledWith(scenario.id, undefined);

    rerender(<BoardScreen scenario={view} step="review" port={{ ...port, submitted: true }} />);
    expect(screen.getByText("AI review is open to the site owner only for now")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sign in with GitHub" })).toBeNull();
    expect(api.grade).not.toHaveBeenCalled();
  });
});
