// @vitest-environment jsdom
// GH-83: the practice workspace. Layout states (tabs, the Approaches lock, run bar chips passing and
// failing, the inspector only while something is selected), the session's runs, and the highest hint
// rung reaching recordAttempt.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Problem } from "@/src/contracts";
import { problemFeedback } from "@/src/problems/feedback";
import { loadProblem } from "@/src/problems/load";
import { modelFeedback, type ModelFeedback } from "@/src/problems/model";
import { recordAttempt } from "@/src/progress/client";
import type { BoardElement } from "@/src/scenario/board";
import { engine } from "@/src/sim";
import { useAttempt } from "../attempts";
import { publicProblem } from "../data";
import { ModelBoard } from "../ModelBoard";
import { StuckButton } from "../Tutor";
import { TutorProvider, type TutorApi } from "../tutorClient";
import type { TutorHintRequest, TutorHintResponse } from "../tutorTypes";
import { EntityPanel } from "./EntityPanel";
import { place, racePoint } from "./racePoints";
import { chipStates, chipSummary, requirementChips } from "./requirements";
import { interviewerAsks, nextAction } from "./ResultsDrawer";
import { Chips } from "./RunBar";
import { addRun, changeSince, loadRuns, RUNS_KEPT } from "./sessionRuns";
import { LockedApproaches, useWorkspace, Workspace, type Frame } from "./Workspace";

vi.mock("@/src/progress/client", () => ({ recordAttempt: vi.fn(async () => {}) }));

// The whiteboard is Excalidraw; here it is a stand-in that holds a database and one card per entity,
// applies patches as the real board does, and offers buttons to select a card or nothing.
vi.mock("@/src/scenario/WhiteboardLoader", () => ({
  WhiteboardLoader: function Fake(props: {
    domain?: { entities: { id: string }[] };
    onGraph: (g: unknown, w: string[], els: readonly BoardElement[]) => void;
    onHandle: (h: unknown) => void;
    onEntity?: (e: { elementId: string; entityId: string } | null) => void;
    onSelect: (s: null) => void;
  }) {
    useEffect(() => {
      let els = [
        { id: "db-el", type: "rectangle", isDeleted: false, customData: { sdm: { type: "database", id: "db1", label: "Main database" } } },
        ...(props.domain?.entities ?? []).map((e) => ({ id: `card-${e.id}`, type: "rectangle", isDeleted: false, customData: { sdmEntity: { id: e.id } } })),
      ] as unknown as BoardElement[];
      props.onGraph(null, [], els);
      props.onHandle({
        add() {}, focus() {}, overview() {}, reveal() {},
        patch(id: string, fn: (e: BoardElement) => BoardElement) {
          els = els.map((e) => (e.id === id ? fn(e) : e));
          props.onGraph(null, [], els);
        },
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return (
      <div>
        <button type="button" onClick={() => props.onEntity?.({ elementId: "card-member", entityId: "member" })}>select member card</button>
        <button type="button" onClick={() => { props.onEntity?.(null); props.onSelect(null); }}>select nothing</button>
      </div>
    );
  },
}));

beforeEach(() => {
  vi.mocked(recordAttempt).mockClear();
  window.sessionStorage.clear();
  window.localStorage.clear();
});
afterEach(cleanup);

const frame: Frame = { id: "x", title: "A problem", pattern: "Caching", tier: "Core", minutes: 8, brief: <p>The brief text</p>, next: { id: "y", title: "The next one" } };

function Shell(props: { inspector?: ReactNode; locked?: boolean; drawer?: ReactNode }) {
  const ws = useWorkspace();
  return (
    <Workspace
      frame={frame} ws={ws}
      hints={<p>hint ladder</p>}
      approaches={props.locked ? <LockedApproaches onShow={() => {}} /> : <p>approach list</p>}
      approachesLocked={props.locked}
      runs={<p>runs list</p>}
      board={<p>the board</p>}
      bar={<p>the bar</p>}
      drawer={props.drawer}
      inspector={props.inspector}
      onCloseInspector={() => {}}
    />
  );
}

describe("workspace layout", () => {
  it("has a top bar, four tabs that keep every panel mounted, and the board with its bar", () => {
    render(<Shell />);
    expect(screen.getByRole("heading", { level: 1, name: "A problem" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "All practice" }).getAttribute("href")).toBe("/practice");
    expect(screen.getByRole("link", { name: /Next problem: The next one/ }).getAttribute("href")).toBe("/practice/y");
    const tabs = within(screen.getByRole("tablist", { name: "Problem panel" })).getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Brief", "Hints", "Approaches", "Runs"]);
    expect(screen.getByText("The brief text")).toBeTruthy();
    expect(screen.getByText("hint ladder").closest("[role=tabpanel]")!.hasAttribute("hidden")).toBe(true);

    fireEvent.click(screen.getByRole("tab", { name: "Hints" }));
    expect(screen.getByText("hint ladder").closest("[role=tabpanel]")!.hasAttribute("hidden")).toBe(false);
    expect(screen.getByText("The brief text").closest("[role=tabpanel]")!.hasAttribute("hidden")).toBe(true); // hidden, not gone

    fireEvent.keyDown(screen.getByRole("tab", { name: "Hints" }), { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Approaches" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("the board")).toBeTruthy();
    expect(screen.getByText("the bar")).toBeTruthy();
  });

  it("marks Approaches as locked and offers Show", () => {
    render(<Shell locked />);
    const tab = screen.getByRole("tab", { name: "Approaches" });
    expect(tab.querySelector("svg")).toBeTruthy(); // the lock
    fireEvent.click(tab);
    expect(screen.getByRole("button", { name: "Show the approaches" })).toBeTruthy();
  });

  it("shows the inspector only while something is selected", () => {
    const { rerender } = render(<Shell />);
    expect(screen.queryByRole("region", { name: "Inspector" })).toBeNull();
    rerender(<Shell inspector={<p>settings</p>} />);
    expect(within(screen.getByRole("region", { name: "Inspector" })).getByText("settings")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Close the inspector" })).toBeTruthy();
  });

  it("has Problem, Board and Result tabs for phones", () => {
    render(<Shell />);
    const phone = within(screen.getByRole("tablist", { name: "Workspace" })).getAllByRole("tab");
    expect(phone.map((t) => t.textContent)).toEqual(["Problem", "Board", "Result"]);
  });
});

describe("run bar chips", () => {
  const problem = publicProblem(loadProblem("one-database-melts"));
  const tcs = problem.testCases;

  it("says each requirement before a run, then pass or fail with the number the run got", () => {
    const chips = requirementChips(tcs, false);
    expect(chips.length).toBe(tcs.flatMap((t) => t.invariants.filter((i) => i.kind !== "monthly_cost_below")).length);
    expect(chips.some((c) => /p99 under \d+ ms/.test(c.label))).toBe(true);
    const idle = chipStates(chips, tcs, null);
    expect(idle.every((c) => c.status === "idle" && !c.actual)).toBe(true);
    expect(chipSummary(idle)).toBe(`${chips.length} requirements`);

    const start = problemFeedback(engine, problem, problem.start!);
    const after = chipStates(chips, tcs, start.results);
    expect(after.some((c) => c.status === "fail")).toBe(true); // the start design is the fault to find
    expect(after.every((c) => c.status !== "idle" && c.actual)).toBe(true);

    const best = [...problem.approaches].sort((a, b) => b.rank - a.rank)[0];
    const fixed = chipStates(chips, tcs, problemFeedback(engine, problem, best.graph!).results);
    expect(fixed.every((c) => c.status === "pass")).toBe(true);
    expect(chipSummary(fixed)).toBe(`${chips.length} of ${chips.length} met`);

    render(<Chips chips={after} testCases={tcs} />);
    const items = screen.getAllByRole("listitem").filter((li) => li.hasAttribute("data-status"));
    expect(items.map((li) => li.getAttribute("data-status"))).toEqual(after.map((c) => c.status));
    expect(items.find((li) => li.getAttribute("data-status") === "fail")!.textContent).toMatch(/not met/);
  });

  it("leaves cost out unless the problem checks it", () => {
    const tc = { ...tcs[0], invariants: [...tcs[0].invariants, { id: "cost", kind: "monthly_cost_below" as const, usd: 100 }] };
    expect(requirementChips([tc], false).some((c) => c.kind === "monthly_cost_below")).toBe(false);
    expect(requirementChips([tc], true).find((c) => c.kind === "monthly_cost_below")!.label).toMatch(/^cost under £\d+\.\d\d a month$/);
  });

  it("names one next action, and the approaches once it passes", () => {
    const start = problemFeedback(engine, problem, problem.start!);
    expect(nextAction(start).tone).not.toBe("done");
    expect(nextAction({ ...start, passed: true }).tone).toBe("done");
  });
});

describe("session runs", () => {
  it("keeps the last runs and says what changed since the one before", () => {
    let runs = addRun(window.sessionStorage, "p", { passed: false, met: 1, total: 3, p99Ms: 1200, bottleneck: "Database" });
    runs = addRun(window.sessionStorage, "p", { passed: true, met: 3, total: 3, p99Ms: 84, bottleneck: "Cache" });
    expect(runs.map((r) => r.n)).toEqual([1, 2]);
    expect(loadRuns(window.sessionStorage, "p")).toEqual(runs);
    expect(changeSince(undefined, runs[0])).toBeNull();
    expect(changeSince(runs[0], runs[1])).toBe("p99 1.2 s → 84 ms · 2 more met · busiest now Cache · now passes");
    for (let i = 0; i < RUNS_KEPT; i++) runs = addRun(window.sessionStorage, "p", { passed: true, met: 3, total: 3 });
    expect(runs).toHaveLength(RUNS_KEPT);
    expect(runs.at(-1)!.n).toBe(RUNS_KEPT + 2);
  });
});

describe("approach race", () => {
  it("places p99 on a log scale and cost on a linear one", () => {
    const problem = publicProblem(loadProblem("one-database-melts"));
    const pts = problem.approaches.map((a) => racePoint(a.id, a.title, problemFeedback(engine, problem, a.graph!).results[0]));
    const { placed } = place(pts, 100);
    expect(placed.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)).toBe(true);
    const fast = [...placed].sort((a, b) => a.p99Ms - b.p99Ms);
    expect(fast[0].x).toBeLessThanOrEqual(fast.at(-1)!.x);
  });
});

describe("data-model board", () => {
  const problem = publicProblem(loadProblem("embed-reference-or-copy"));

  it("uses segmented choices, not a native select or stacked radios, and keeps the keyboard working", () => {
    const onPatch = vi.fn();
    render(<EntityPanel entityId="member" domain={problem.domain!} card={{ id: "member", storage: { positions: "embedded" } }} stores={[{ id: "db1", label: "Main database" }, { id: "db2", label: "Graph store" }]} onPatch={onPatch} />);
    expect(document.querySelector("select")).toBeNull();
    expect(document.querySelector("input[type=radio]")).toBeNull();
    const group = screen.getByRole("radiogroup", { name: "Member's positions" });
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual(["Embedded", "Reference", "Copied"]);
    expect(radios[0].getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("Kept inside each record, like a nested list.")).toBeTruthy(); // the one-line hint
    fireEvent.keyDown(radios[0], { key: "ArrowRight" });
    expect(onPatch).toHaveBeenLastCalledWith({ storage: { positions: "reference" } });
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Kept in" })).getByRole("radio", { name: "Graph store" }));
    expect(onPatch).toHaveBeenLastCalledWith({ store: "db2" });
  });

  it("opens the inspector on a selected card, turns chips on a check, and unlocks Approaches on a pass", async () => {
    let pass = false;
    const check = (p: Problem, m: unknown): ModelFeedback => {
      const real = modelFeedback(p, m);
      return pass ? { ...real, passed: true, checks: real.checks.map((c) => ({ ...c, pass: true, actual: 0 })) } : real;
    };
    render(<ModelBoard problem={problem} terms={[]} check={check} frame={frame} />);
    expect(screen.queryByRole("region", { name: "Entity" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "select member card" }));
    const inspector = screen.getByRole("region", { name: "Entity" });
    fireEvent.click(within(within(inspector).getByRole("radiogroup", { name: "Kept in" })).getByRole("radio", { name: "Database" }));
    fireEvent.click(screen.getByRole("button", { name: "select nothing" }));
    expect(screen.queryByRole("region", { name: "Entity" })).toBeNull();

    const bar = screen.getAllByRole("list", { name: "Requirements" })[0];
    expect(within(bar).getAllByRole("listitem").every((li) => li.getAttribute("data-status") === "idle")).toBe(true);
    expect(screen.getByRole("tab", { name: "Approaches" }).querySelector("svg")).toBeTruthy();

    fireEvent.click(screen.getAllByRole("button", { name: "Check" })[0]);
    await waitFor(() => expect(within(bar).getAllByRole("listitem").some((li) => li.getAttribute("data-status") === "fail")).toBe(true));
    expect(screen.getByRole("region", { name: "Results" })).toBeTruthy();
    expect(within(screen.getByRole("tab", { name: "Runs" })).queryByText("x")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Runs" }));
    expect(screen.getByRole("list", { name: "This session’s runs" }).children).toHaveLength(1);

    pass = true;
    fireEvent.click(screen.getAllByRole("button", { name: "Check again" })[0]);
    await waitFor(() => expect(screen.getByRole("tab", { name: "Approaches" }).getAttribute("aria-selected")).toBe("true"));
    expect(screen.getByRole("tab", { name: "Approaches" }).querySelector("svg")).toBeNull();
    expect(within(bar).getAllByRole("listitem").every((li) => li.getAttribute("data-status") === "pass")).toBe(true);
    expect(within(screen.getByRole("tabpanel", { name: "Approaches" })).getByRole("link", { name: "Next problem: The next one" })).toBeTruthy();
  });
});

describe("hints reach recordAttempt", () => {
  const graph = { version: 1 as const, nodes: [{ id: "a", type: "app_server" as const, profile: "generic", params: {} }], edges: [] };
  const api = {
    start: vi.fn(async () => ({ sessionId: "s1", remainingToday: 4 })),
    hint: vi.fn(async (b: TutorHintRequest): Promise<TutorHintResponse> => ({ rung: (b.showMe ? 5 : api.hint.mock.calls.length) as TutorHintResponse["rung"], hintMd: "A hint.", ceiling: 3, hintsLeft: 3, cites: [] })),
    explain: vi.fn(),
  };
  const problem = publicProblem(loadProblem("one-database-melts"));

  // The boards' wiring: the highest rung StuckButton reports goes into record().
  function Board() {
    const { record } = useAttempt(problem);
    const [top, setTop] = useState(0);
    return (
      <>
        <StuckButton problemId={problem.id} design={() => ({ graph })} terms={[]} onRung={(r) => setTop((x) => Math.max(x, r))} />
        <button type="button" onClick={() => record(true, top)}>pass</button>
      </>
    );
  }

  it("passes the highest rung reached as hints", async () => {
    render(<TutorProvider problemId={problem.id} api={api as unknown as TutorApi}><Board /></TutorProvider>);
    fireEvent.click(screen.getByRole("button", { name: "I’m stuck" }));
    await screen.findByText(/Hint 1 of 3/);
    fireEvent.click(screen.getByRole("button", { name: "Another hint" }));
    await screen.findByText(/Hint 2 of 3/);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "pass" })));
    expect(vi.mocked(recordAttempt).mock.calls[0][0]).toMatchObject({ itemId: problem.id, passed: true, hints: 2 });
  });

  it("records no hints as 0", () => {
    function Plain() {
      const { record } = useAttempt(problem);
      return <button type="button" onClick={() => record(false)}>fail</button>;
    }
    render(<Plain />);
    fireEvent.click(screen.getByRole("button", { name: "fail" }));
    expect(vi.mocked(recordAttempt).mock.calls[0][0]).toMatchObject({ passed: false, hints: 0 });
  });
});

describe("interviewerAsks (GH-87)", () => {
  const sim = (inv: { label: string; pass: boolean }[], util: number) => ({ passed: false, results: [{ invariants: inv.map((i) => ({ ...i, id: i.label, actual: 0, threshold: 0 })), nodes: [{ id: "db", utilisation: util, throughputRps: 1, bottleneck: true }], warnings: [], ops: {} }] }) as never;
  it("asks about the failed requirement first, then the busiest part, then growth", () => {
    expect(interviewerAsks(sim([{ label: "p99 under 100 ms", pass: false }], 1.2))).toMatch(/misses “p99 under 100 ms”/);
    expect(interviewerAsks(sim([{ label: "x", pass: true }], 0.72), () => "Shop database")).toMatch(/^Shop database is your busiest part at 72%/);
    expect(interviewerAsks(sim([], 0.1))).toMatch(/^If the load doubled/);
    expect(interviewerAsks({ passed: false, checks: [{ label: "Rename", pass: false }], gaps: [], lines: [] } as never)).toMatch(/“Rename” is over its limit/);
  });
});
