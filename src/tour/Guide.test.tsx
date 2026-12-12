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
import { canvasToGraph } from "@/src/whiteboard/toGraph";
import { connect } from "./board";
import { GUIDE_KEY } from "./progress";
import { tourRound } from "./round";
import { LINKS, type Link } from "./stages";
import { TOUR_KEY } from "./storage";
import { TourLauncher } from "./TourLauncher";

vi.mock("server-only", () => ({}));
// Excalidraw needs a real browser. This board keeps real elements and reads them with the real reader.
let draw: (fn: (els: readonly El[]) => readonly El[]) => void = () => {};
const tool = vi.fn();
const showRead = vi.fn();
vi.mock("@/src/scenario/BoardScreen", async () => {
  const { useEffect, useState } = await import("react");
  return {
    BoardScreen: ({ port, scenario }: { port: SubmitPort; scenario: { id: string } }) => {
      const [els, setEls] = useState<readonly El[]>(() => {
        const saved = load(window.localStorage, scenario.id).elements as El[];
        return saved.length ? saved : (port.starter as unknown as El[]);
      });
      useEffect(() => { draw = setEls; port.onBoard?.({ edit: setEls, arrowTool: tool, showRead } as never); }, [port]);
      useEffect(() => {
        window.localStorage.setItem(`sdm:scenario:${scenario.id}`, JSON.stringify({ elements: els }));
        port.onElements?.(els as never);
        port.onGraph?.(canvasToGraph(els as never).graph as DesignGraph, (id) => id);
      }, [els, port, scenario.id]);
      return <div data-testid="board" />;
    },
  };
});
vi.mock("@/src/practice/lab/DesignRun", () => ({ DesignRunButton: () => null }));
const { loadHidden } = await import("@/src/content/hidden");
const { GuidedBuild } = await import("./GuidedBuild");

const { pub, hidden } = tourRound(loadScenario(TOUR_SLICE), loadHidden(TOUR_SLICE));
const open = () => render(<GuidedBuild doc={buildDoc(pub, hidden)} scenario={{ ...toView(pub), id: `${TOUR_SLICE}:build` }} interviewHref="/x" />);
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
    expect(coach().textContent).toContain("Arrow 1 of 4");
    expect(tool).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole("button", { name: "Run the checks" })).toHaveProperty("disabled", true);
    act(() => draw((els) => connect(els, { from: "lb", to: "client" } as Link)));
    expect(coach().textContent).toContain("Arrow 1 of 4");
    expect(coach().querySelector("[data-why]")!.textContent).toMatch(/wrong way round/);
    act(() => draw((els) => connect(els, LINKS[0])));
    expect(coach().textContent).toContain("Arrow 2 of 4");
    expect(coach().querySelector("[data-why]")).toBeNull(); // the missed try is cleared
    for (const n of [3, 4]) {
      click("Show me");
      expect(coach().textContent).toContain(`Arrow ${n} of 4`);
    }
    click("Show me");
    await at("What I understood");
    expect(showRead).toHaveBeenLastCalledWith(true);
    // Phones: the board's own list would cover the boxes, so it is hidden and the card says the paths.
    expect(coach().querySelector("[data-paths]")!.textContent).toContain("redirect: Visitors → Load balancer → Link service → (Cache, then Database on a miss)");
    expect(document.querySelector("[data-coach] style")!.textContent).toMatch(/max-width: 1023px.*\[data-read-back\] section.*display: none/);
  });

  it("runs for real, explains that run, breaks it, and hands over to the call", async () => {
    open();
    click("Start connecting");
    for (let i = 0; i < 4; i++) click("Show me");
    await at("What I understood");
    click("That is right");
    await at("Run it");
    click("Run the checks");
    await at("How slow is slow?");
    const cell = (kind: string) => document.querySelector(`[data-check="${kind}"] .num`)!.textContent!;
    const figure = () => coach().querySelector("[data-figure]")!.textContent;
    const p99 = cell("p99_below");
    expect(figure()).toBe(p99);
    click("Next");
    expect(title()).toBe("How busy is each box?");
    click("Next");
    expect(figure()).toBe(cell("monthly_cost_below"));
    click("Next");
    expect(figure()).toBe("3 of 3");
    click("Next");
    click("Remove the cache arrow");
    await waitFor(() => expect(coach().textContent).toMatch(/times what it can serve/), { timeout: 20_000 });
    expect(coach().textContent).toContain(`from ${p99} to ${cell("p99_below")}`);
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

  it("resumes the step after a reload, running the board again for its numbers", async () => {
    const a = open();
    click("Start connecting");
    for (let i = 0; i < 4; i++) click("Show me");
    await at("What I understood");
    click("That is right");
    click("Run the checks");
    await at("How slow is slow?");
    click("Next");
    const said = coach().textContent;
    a.unmount();
    open();
    expect(title()).toBe("How busy is each box?");
    await waitFor(() => expect(coach().textContent).toBe(said), { timeout: 20_000 });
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
