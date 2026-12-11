// @vitest-environment jsdom
// GH-64: the predict, spot and count formats, attempts and variants. The worker is replaced by the
// same functions run in-thread, so the numbers on screen are the simulator's.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Problem, SimResult } from "@/src/contracts";
import { modelFeedback } from "@/src/problems/model";
import { loadProblem, loadProblems } from "@/src/problems/load";
import { predictResult, spotResult } from "@/src/problems/questions";
import { RunResults } from "@/src/scenario/RunResults";
import { engine } from "@/src/sim";
import { ApproachCard } from "./ApproachCard";
import { parseSeed, variantLine, variantValues } from "./attempts";
import { publicProblem } from "./data";
import { Limits } from "./Limits";
import { PredictQuestion } from "./PredictQuestion";
import { recordAttempt } from "@/src/progress/client";
import type { Ask, AskBody } from "./questionClient";
import { SpotQuestion } from "./SpotQuestion";

vi.mock("@/src/progress/client", () => ({ recordAttempt: vi.fn(async () => {}) }));

const ask = (async (req: AskBody) => {
  if (req.kind === "predict") return { rows: predictResult(engine, req.problem, req.guesses, { values: req.values, seed: 1 }).rows };
  const { correct, answer, options, notes } = spotResult(engine, req.problem, req.choice, { seed: 1 });
  return { correct, answer, options, notes };
}) as Ask;

beforeEach(() => vi.mocked(recordAttempt).mockClear());
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("predict the p99", () => {
  const problem = publicProblem(loadProblem("p99-is-not-the-mean"));

  it("shows each guess against the p99 and the mean, and records the attempt", async () => {
    render(<PredictQuestion problem={problem} terms={[]} ask={ask} fix={<p>the fix board</p>} />);
    expect(screen.queryByText("the fix board")).toBeNull(); // the prediction comes first
    const sliders = screen.getAllByRole("slider");
    expect(sliders).toHaveLength(problem.predict!.bands.length);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    const result = await screen.findByRole("region", { name: "How close you were" }, { timeout: 30_000 });
    const rows = within(result).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(problem.predict!.bands.length);
    expect(within(result).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Load", "Your guess", "p99", "Mean", "In range?"]);
    expect(result.textContent).toMatch(/times the mean/);
    expect(result.querySelector("svg")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Now fix it" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Fix the design" }));
    expect(screen.getByText("the fix board")).toBeTruthy(); // the fix replaces the question's workspace
    expect(recordAttempt).toHaveBeenCalledTimes(1);
    expect(vi.mocked(recordAttempt).mock.calls[0][0]).toMatchObject({ itemKind: "problem", itemId: problem.id, patternIds: [problem.pattern, ...problem.secondary], seed: 0 });
  }, 60_000);
});

describe("spot the failure", () => {
  const problem = publicProblem(loadProblem("cache-goes-down"));
  const wrong = problem.spot!.options.find((o) => o.id !== problem.spot!.answer)!;

  it("runs every option, marks the answer and explains a wrong pick with numbers", async () => {
    render(<SpotQuestion problem={problem} terms={[]} ask={ask} board={false} />);
    const check = screen.getByRole("button", { name: "Check my answer" }) as HTMLButtonElement;
    expect(check.disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: wrong.label }));
    fireEvent.click(check);
    const result = await screen.findByRole("heading", { name: "Not this time." }, { timeout: 30_000 });
    const section = result.closest("section")!;
    const items = [...section.querySelector("ul")!.children] as HTMLElement[];
    expect(items).toHaveLength(problem.spot!.options.length);
    expect(items[0].textContent).toContain("Your pick");
    expect(items[1].textContent).toContain("The answer");
    expect(section.textContent).not.toContain("%{");
    expect(section.textContent).toMatch(/\d+(\.\d+)?%/);
    expect(vi.mocked(recordAttempt).mock.calls[0][0]).toMatchObject({ itemId: problem.id, passed: false });
  }, 60_000);
});

describe("count-graded problems", () => {
  it("names each approach with its checks, every number filled in", () => {
    for (const p of loadProblems().filter((x) => x.grading === "model")) {
      for (const a of p.approaches) {
        const html = renderToStaticMarkup(createElement(ApproachCard, { feedback: modelFeedback(p, a.model), unchanged: false, terms: [] }));
        expect(html).toContain(`Your approach: ${a.title.replaceAll("'", "&#x27;")}`);
        expect(html).toContain('aria-label="Checks"');
        expect(html).not.toContain("%{");
      }
    }
  });
});

describe("what the simulator can't show", () => {
  it("lists each limit, and nothing when there are none", () => {
    render(<Limits limits={["No **cache** warm-up.", "No retries."]} terms={[]} />);
    expect(within(screen.getByRole("region", { name: "What this simulator can’t show" })).getAllByRole("listitem")).toHaveLength(2);
    cleanup();
    const { container } = render(<Limits limits={[]} terms={[]} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("variants", () => {
  const withParams = loadProblems().find((p) => Object.keys(p.params).length > 0) as Problem;

  it("reads ?seed=N and ignores anything else", () => {
    expect(parseSeed("?seed=7")).toBe(7);
    for (const s of ["", "?seed=0", "?seed=-1", "?seed=1.5", "?seed=x", "?seed=2000000"]) expect(parseSeed(s)).toBe(0);
  });

  it("draws each param inside its range, and says what changed", () => {
    expect(variantValues(withParams.params, 0)).toEqual({});
    expect(variantLine(withParams, {})).toBeNull();
    const v = variantValues(withParams.params, 42);
    for (const [k, s] of Object.entries(withParams.params)) expect(v[k]).toBeGreaterThanOrEqual(s.min), expect(v[k]).toBeLessThanOrEqual(s.max);
    expect(variantLine(withParams, v)).toMatch(/^A new variant/);
  });

  it("passes the seed's values to the predict run", async () => {
    window.history.replaceState(null, "", "/practice/p99-is-not-the-mean?seed=3");
    const spy = vi.fn(ask);
    render(<PredictQuestion problem={publicProblem(loadProblem("p99-is-not-the-mean"))} terms={[]} ask={spy as unknown as Ask} />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await waitFor(() => expect(recordAttempt).toHaveBeenCalled(), { timeout: 30_000 });
    expect(vi.mocked(recordAttempt).mock.calls[0][0].seed).toBe(3);
  }, 60_000);
});

describe("run results on a problem", () => {
  const r = { ops: { read: { errorRate: 0 } }, nodes: [], invariants: [], warnings: [], monthlyCostUsd: 0 } as unknown as SimResult;
  it("hides cost where nothing is costed", () => {
    expect(renderToStaticMarkup(createElement(RunResults, { mine: r, refs: [], testCaseLabel: "t" }))).toContain("Estimated cloud bill");
    expect(renderToStaticMarkup(createElement(RunResults, { mine: r, refs: [], testCaseLabel: "t", showCost: false }))).not.toContain("Estimated cloud bill");
  });
});
