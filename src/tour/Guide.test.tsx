// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DesignGraph } from "@/src/contracts";
import { loadScenario } from "@/src/content";
import { GUIDED_HREF, TOUR_SLICE } from "@/src/home/loop";
import type { SubmitPort } from "@/src/scenario/BoardScreen";
import { load } from "@/src/scenario/persist";
import { toView } from "@/src/scenario/view";
import { buildDoc } from "@/src/slices/doc";
import type { El } from "@/src/whiteboard/outline";
import { boardToGraph } from "@/src/scenario/board";
import { connect } from "./board";
import { GUIDE_KEY } from "./progress";
import { LINKS, type Link } from "./stages";
import { TOUR_KEY } from "./storage";
import { TourLauncher } from "./TourLauncher";

vi.mock("server-only", () => ({}));
// Excalidraw needs a real browser. This board keeps real elements and reads them with the real reader.
let draw: (fn: (els: readonly El[]) => readonly El[]) => void = () => {};
const tool = vi.fn();
const showRead = vi.fn();
const connecting = vi.fn();
const deselect = vi.fn();
vi.mock("@/src/scenario/BoardScreen", async () => {
  const { useEffect, useState } = await import("react");
  return {
    BoardScreen: ({ port, scenario }: { port: SubmitPort; scenario: { id: string } }) => {
      const [els, setEls] = useState<readonly El[]>(() => {
        const saved = load(window.localStorage, scenario.id).elements as El[];
        return saved.length ? saved : (port.starter as unknown as El[]);
      });
      useEffect(() => { draw = setEls; port.onBoard?.({ edit: setEls, arrowTool: tool, showRead, connecting, deselect } as never); }, [port]);
      useEffect(() => {
        window.localStorage.setItem(`sdm:scenario:${scenario.id}`, JSON.stringify({ elements: els }));
        port.onElements?.(els as never);
        port.onGraph?.(boardToGraph(els as never).graph as DesignGraph, (id) => id);
      }, [els, port, scenario.id]);
      return <div data-testid="board" />;
    },
  };
});
// The real one runs 100,000 requests. This has its dialog and what the tour reads in it.
let verdictIn: (head: string) => void = () => {};
const played = vi.fn();
vi.mock("@/src/practice/lab/DesignRun", async () => {
  const { useRef, useState } = await import("react");
  return {
    DesignRunButton: ({ testCases }: { testCases: readonly { id: string }[] }) => {
      const [open, setOpen] = useState(false);
      const [head, setHead] = useState<string | null>(null);
      const ref = useRef<HTMLDialogElement>(null);
      verdictIn = setHead;
      played(testCases[0].id);
      const end = () => { setOpen(false); setHead(null); };
      return (
        <>
          <button type="button" onClick={() => { setOpen(true); ref.current!.close = end; }}>Run for real</button>
          <dialog ref={ref} open={open}>{open && <div data-design-run><button type="button" onClick={end}>Close replay</button>{head && <><div data-verdict="ok"><p>{head}</p></div><span data-event /></>}</div>}</dialog>
        </>
      );
    },
  };
});
const { loadHidden } = await import("@/src/content/hidden");
const { GuidedBuild } = await import("./GuidedBuild");

const pub = loadScenario(TOUR_SLICE);
const open = () => render(<GuidedBuild doc={buildDoc(pub, loadHidden(TOUR_SLICE))} scenario={{ ...toView(pub), id: `${TOUR_SLICE}:build` }} interviewHref="/x" />);
const coach = () => screen.getByRole("region", { name: "Guided first run" });
const title = () => coach().querySelector("h2")!.textContent;
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const at = async (t: string) => waitFor(() => expect(title()).toBe(t), { timeout: 20_000 });

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, "", GUIDED_HREF);
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce") || q.includes("min-width"), media: q, addEventListener() {}, removeEventListener() {} })) as never;
  window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } } as never;
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as never;
});
afterEach(cleanup);

describe("the guided first run", () => {
  it("moves on only when the read graph has the arrow, and says why a wrong one is not it", async () => {
    open();
    expect(title()).toBe("The parts");
    click("Start connecting");
    expect(coach().textContent).toContain("Arrow 1 of 11");
    expect(tool).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole("button", { name: "Run the checks" })).toHaveProperty("disabled", true);
    act(() => draw((els) => connect(els, { from: "lb", to: "client" } as Link)));
    expect(coach().textContent).toContain("Arrow 1 of 11");
    expect(coach().querySelector("[data-why]")!.textContent).toMatch(/wrong way round/);
    act(() => draw((els) => connect(els, LINKS[0])));
    expect(coach().textContent).toContain("Arrow 2 of 11");
    expect(coach().querySelector("[data-why]")).toBeNull(); // the missed try is cleared
    for (const n of [3, 4]) {
      click("Show me");
      expect(coach().textContent).toContain(`Arrow ${n} of 11`);
    }
    click("Show me");
    await at("What I understood");
    expect(showRead).toHaveBeenLastCalledWith(true);
    // Phones: the board's own list would cover the boxes, so it is hidden and the card says the paths.
    expect(coach().querySelector("[data-paths]")!.textContent).toContain("redirect: Visitors → Load balancer → Redirect service → (Hot links, then Links on a miss)");
    expect(document.querySelector("[data-coach] style")!.textContent).toMatch(/max-width: 1023px.*\[data-read-back\] section.*\[data-chip\],.*display: none/);
  });

  it("names the two boxes and why, and draws the arrow when one is pressed and then the other (GH-121)", () => {
    open();
    click("Start connecting");
    const asked = () => connecting.mock.calls.at(-1)![0];
    expect(asked()).toMatchObject({ from: "client", to: "lb" });
    expect(coach().textContent).toContain("Visitors → Load balancer");
    act(() => asked().onConnect("client", "app"));
    expect(coach().querySelector("[data-why]")!.textContent).toBe("I read that as Visitors → Redirect service. This one goes from Visitors to Load balancer.");
    act(() => asked().onConnect("client", "lb"));
    expect(coach().textContent).toContain("Arrow 2 of 11");
    expect(asked()).toMatchObject({ from: "lb", to: "app" });
    act(() => asked().onConnect("client", "lb"));
    expect(coach().querySelector("[data-why]")!.textContent).toMatch(/already there/);
    act(() => asked().onConnect("app", "db")); // the fourth, drawn early
    expect(coach().textContent).toContain("Arrow 2 of 11");
  });

  it("says an arrow drawn before its turn is right, and which comes first", () => {
    open();
    click("Start connecting");
    act(() => draw((els) => connect(els, LINKS[3])));
    expect(coach().querySelector("[data-why]")!.textContent).toBe("Redirect service → Links is right too, so it stays. This one goes from Visitors to Load balancer.");
  });

  it("puts an open panel away when the step changes", () => {
    open();
    deselect.mockClear();
    click("Start connecting");
    expect(deselect).toHaveBeenCalled();
  });

  const cell = (id: string) => document.querySelector(`[data-check-id="${id}"] .num`)!.textContent!;
  const figure = () => coach().querySelector("[data-figure]")!.textContent;
  // Up to the first run's output.
  const firstRun = async () => {
    open();
    click("Start connecting");
    for (let i = 0; i < 4; i++) click("Show me");
    await at("What I understood");
    click("That is right");
    await at("Run it");
    click("Run the checks");
    await at("How slow is slow?");
  };

  it("builds the design in three runs, explains each, breaks it, and hands over to the call", async () => {
    await firstRun();
    expect(figure()).toBe(cell("redirect_p99"));
    expect(document.querySelector('[data-check-id="create_p99"]')).toBeNull(); // nothing makes links yet
    click("Next");
    await at("Where did the time go?");
    expect(coach().textContent).toMatch(/One click from the middle of that run: Load balancer [\d.]+ ms/);
    click("Next");
    expect(title()).toBe("How busy is each box?");

    click("Make a link");
    expect(title()).toBe("Make a link");
    expect(coach().textContent).toContain("Arrow 5 of 11");
    expect(document.querySelector('[data-check-id="create_p99"]')).toBeNull(); // the last run is judged by its own checks
    expect(screen.getByRole("button", { name: "Run again" })).toHaveProperty("disabled", true);
    for (let i = 0; i < 4; i++) click("Show me");
    await at("Run it again");
    expect(coach().textContent).toContain("400 new links a second");
    click("Run again");
    await at("How long to make a link?");
    expect(figure()).toBe(cell("create_p99"));

    click("Count the clicks");
    expect(coach().textContent).toContain("Arrow 9 of 11");
    for (let i = 0; i < 3; i++) click("Show me");
    await at("Run all of it");
    expect(coach().textContent).toContain("40,000 requests a second");
    click("Run again");
    await at("How far behind are the counts?");
    expect(figure()).toBe(cell("click_lag"));
    click("Next");
    expect(figure()).toBe(cell("budget"));
    click("Next");
    expect(figure()).toBe("12 of 12");
    click("Next");
    expect(title()).toBe("Run it for real");
    expect(coach().textContent).toContain("Step 7 of 9");
    expect(played).toHaveBeenLastCalledWith(pub.testCases.find((tc) => tc.failures.length)!.id); // the case with an event
    click("Run for real");
    await at("Start with the verdict");
    expect(coach().closest("dialog")).not.toBeNull(); // over the page, so a card outside it could not be pressed
    expect(screen.getByRole("button", { name: "Next" })).toHaveProperty("disabled", true);
    act(() => verdictIn("Holds"));
    await waitFor(() => expect(coach().textContent).toContain("Yours says Holds."));
    click("Next");
    expect(title()).toBe("One number a box");
    click("Next");
    expect(title()).toBe("Before, during and after");
    click("Close and go on");
    await at("Break it");
    expect(document.querySelector("dialog[open]")).toBeNull();
    expect(coach().closest("dialog")).toBeNull();
    const p99 = cell("redirect_p99");
    click("Remove the cache arrow");
    await waitFor(() => expect(coach().textContent).toMatch(/times what it can serve/), { timeout: 20_000 });
    expect(coach().textContent).toContain(`from ${p99} to ${cell("redirect_p99")}`);
    click("Put it back");
    await at("Call it");
    expect(document.getElementById("call-it")).toBeTruthy();
    click("Make my call");
    expect(screen.queryByRole("region", { name: "Guided first run" })).toBeNull();
    expect(document.getElementById("call-it")!.className).toMatch(/^flex /);
    expect(window.location.search).not.toContain("guided");
    expect(window.localStorage.getItem(TOUR_KEY)).toBe("done");
    // Plain build mode had no board, so it keeps this one.
    expect(load(window.localStorage, `${TOUR_SLICE}:build`).elements.length).toBeGreaterThan(0);
  }, 60_000);

  it("keeps the message in place while the next arrow is drawn, so a phone's board does not move under the finger", () => {
    open();
    click("Start connecting");
    act(() => draw((els) => connect(els, { from: "lb", to: "client" } as Link)));
    const said = () => coach().querySelector("[data-why]")?.textContent;
    expect(said()).toMatch(/wrong way round/);
    fireEvent.pointerDown(window);
    expect(said()).toMatch(/wrong way round/);
    act(() => draw((els) => connect(els, LINKS[0])));
    fireEvent.pointerUp(window);
    expect(said()).toBeUndefined();
    expect(coach().textContent).toContain("Arrow 2 of 11");
  });

  it("marks an arrow drawn by hand with the requests it carries", async () => {
    open();
    click("Start connecting");
    act(() => draw((els) => connect(els, LINKS[0])));
    act(() => draw((els) => connect(els, { from: "lb", to: "app" } as Link)));
    await waitFor(() => {
      const els = load(window.localStorage, `${TOUR_SLICE}:build:guided`).elements;
      expect(boardToGraph(els as never).graph.edges.find((e) => e.to === "app")!.ops).toEqual(["redirect", "click_event"]);
    });
    expect(coach().textContent).toContain("Arrow 3 of 11");
  });

  it("resumes the step after a reload, running the board again for its numbers", async () => {
    await firstRun();
    click("Next");
    await at("Where did the time go?");
    click("Next");
    const said = coach().textContent;
    cleanup();
    open();
    expect(title()).toBe("How busy is each box?");
    await waitFor(() => expect(coach().textContent).toBe(said), { timeout: 20_000 });
  }, 60_000);

  it("leaves no part-built run behind when it is skipped halfway", async () => {
    await firstRun();
    click("Skip the tour");
    expect(screen.queryByRole("list", { name: "Versions" })).toBeNull();
    expect(document.querySelector("[data-checks]")).toBeNull();
  }, 60_000);

  it("can be skipped, which ends it and is remembered", () => {
    open();
    click("Start connecting");
    click("Skip the tour");
    expect(screen.queryByRole("region", { name: "Guided first run" })).toBeNull();
    expect(window.localStorage.getItem(TOUR_KEY)).toBe("done");
    expect(window.localStorage.getItem(GUIDE_KEY)).toBeNull();
    expect(tool).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("button", { name: "What about B?" })).toBeTruthy();
  });

  it("leaves a build board the learner already has alone", () => {
    const own = [{ id: "mine", type: "text" }];
    window.localStorage.setItem(`sdm:scenario:${TOUR_SLICE}:build`, JSON.stringify({ elements: own }));
    open();
    click("Start connecting");
    click("Show me");
    click("Skip the tour");
    expect(load(window.localStorage, `${TOUR_SLICE}:build`).elements).toEqual(own);
  });
});

describe("the launcher", () => {
  it("opens the guided run, and offers it once", () => {
    const a = render(<TourLauncher />);
    for (const l of screen.getAllByRole("link", { name: "Take the tour" })) expect(l.getAttribute("href")).toBe(GUIDED_HREF);
    expect(screen.getByLabelText("Tour offer")).toBeTruthy();
    click("No thanks");
    expect(screen.queryByLabelText("Tour offer")).toBeNull();
    a.unmount();
    render(<TourLauncher />);
    expect(screen.queryByLabelText("Tour offer")).toBeNull();
    expect(screen.getAllByRole("link", { name: "Take the tour" })).toHaveLength(1);
  });
});
