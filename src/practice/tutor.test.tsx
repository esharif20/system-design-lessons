// @vitest-environment jsdom
// GH-68: the hint ladder and explain-back on the practice page, against a fake of GH-67's routes.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Problem } from "@/src/contracts";
import { loadProblem } from "@/src/problems/load";
import { ScenarioApiError } from "@/src/scenario/api";
import { publicProblem } from "./data";
import { farOff, PredictQuestion } from "./PredictQuestion";
import type { Ask } from "./questionClient";
import { ExplainBack, StuckButton } from "./Tutor";
import { createTutorApi, TutorProvider, type TutorApi } from "./tutorClient";
import type { TutorHintRequest, TutorHintResponse } from "./tutorTypes";

vi.mock("@/src/progress/client", () => ({ recordAttempt: vi.fn(async () => {}) }));

const graph = { version: 1 as const, nodes: [{ id: "a", type: "app_server" as const, profile: "generic", params: {} }], edges: [] };

function fakeApi(over: Partial<TutorApi> = {}) {
  let rung = 0;
  const base = {
    start: vi.fn(async () => ({ sessionId: "s1", remainingToday: 4 })),
    hint: vi.fn(async (b: TutorHintRequest): Promise<TutorHintResponse> => {
      rung = b.showMe ? 5 : rung + 1;
      // Cites come only with the reveal (rung 5).
      return { rung: rung as TutorHintResponse["rung"], hintMd: `Hint at rung ${rung}.`, ceiling: 2, hintsLeft: 6 - rung, cites: rung === 5 ? [{ book: "ddia-1e", chapter: 1, section: "Describing Performance" }] : [] };
    }),
    explain: vi.fn(async (_b: unknown) => ({ points: [{ point: "Queues grow near capacity", covered: true }, { point: "The mean hides the tail", covered: false }, { point: null as string | null, covered: false }], nudgeMd: "What happens to the slowest requests?" })),
  };
  return { ...base, ...over } as typeof base;
}
const wrap = (api: TutorApi, node: ReactNode) => render(<TutorProvider problemId="p" api={api}>{node}</TutorProvider>);

afterEach(cleanup);

describe("I'm stuck", () => {
  it("climbs one rung at a time to the ceiling, and gives rung 5 only through Show me", async () => {
    const api = fakeApi();
    wrap(api, <StuckButton problemId="p" design={() => ({ graph })} terms={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "I’m stuck" }));
    await screen.findByText("Hint at rung 1.");
    expect(screen.getByText("Where to look")).toBeTruthy();
    expect(screen.getByText(/Hint 1 of 2 · 5 left/)).toBeTruthy();
    expect(screen.queryByText(/DDIA 1e/)).toBeNull(); // no citation below the reveal
    expect(api.hint.mock.calls[0][0]).toEqual({ sessionId: "s1", problemId: "p", design: { graph } });

    fireEvent.click(screen.getByRole("button", { name: "Another hint" }));
    await screen.findByText("Hint at rung 2.");
    expect((screen.getByRole("button", { name: "Another hint" }) as HTMLButtonElement).disabled).toBe(true); // at the ceiling
    expect(screen.getByText(/as far as the hints go/)).toBeTruthy();
    expect(api.hint.mock.calls.every((c) => !c[0].showMe)).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Show me the approach" }));
    await screen.findByText("Hint at rung 5.");
    expect(api.hint.mock.calls[2][0].showMe).toBe(true);
    expect(screen.getByText("DDIA 1e, ch. 1, Describing Performance")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /hint|Show me/ })).toBeNull();
    expect(api.start).toHaveBeenCalledTimes(1); // one session for the attempt
  });

  it("asks for a design before calling the tutor", async () => {
    const api = fakeApi();
    wrap(api, <StuckButton problemId="p" design={() => null} terms={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "I’m stuck" }));
    await screen.findByText(/Put something on the board first/);
    expect(api.start).not.toHaveBeenCalled();
  });

  it("explains sign-in to a signed-out learner, and access to one without it", async () => {
    const out = fakeApi({ start: vi.fn(async () => { throw new ScenarioApiError("auth_required", "", 401); }) });
    wrap(out, <StuckButton problemId="p" design={() => ({ graph })} terms={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "I’m stuck" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("The tutor needs a sign-in");
    expect(within(alert).getByRole("button", { name: "Sign in with GitHub" })).toBeTruthy();
    cleanup();
    const owner = fakeApi({ start: vi.fn(async () => { throw new ScenarioApiError("owner_only", "", 403); }) });
    wrap(owner, <ExplainBack problemId="p" trigger="solved" design={{ graph }} terms={[]} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Because." } });
    fireEvent.click(screen.getByRole("button", { name: "Check my explanation" }));
    expect((await screen.findByRole("alert")).textContent).toContain("not open to this account");
  });

  it("is not offered outside a tutor provider", () => {
    const { container } = render(<StuckButton problemId="p" design={() => ({ graph })} terms={[]} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("explain it back", () => {
  it("shows the points covered and a nudge, never a score", async () => {
    const api = fakeApi();
    wrap(api, <ExplainBack problemId="p" trigger="prediction_missed" design={{ graph }} values={{ rps: 120 }} prediction={{ op: "read", p99Ms: 40 }} terms={[]} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Requests queue up near capacity.  " } });
    fireEvent.click(screen.getByRole("button", { name: "Check my explanation" }));
    const points = await screen.findByRole("list", { name: "Points" });
    expect(within(points).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["✓Queues grow near capacity: covered", "○The mean hides the tail: not yet", "○One more idea to find"]);
    expect(screen.getByText("What happens to the slowest requests?")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/score|\d+ ?%|\d+\/\d+ points/i);
    expect(api.explain.mock.calls[0][0]).toEqual({ sessionId: "s1", problemId: "p", trigger: "prediction_missed", design: { graph }, values: { rps: 120 }, prediction: { op: "read", p99Ms: 40 }, text: "Requests queue up near capacity." });
  });

  it("opens after a guess more than three times off on the main load, and sends it with the start design", async () => {
    const problem = publicProblem(loadProblem("p99-is-not-the-mean")) as Problem;
    const rows = problem.predict!.bands.map((b, i) => ({ testCase: b.testCase, label: b.testCase, guess: 50, actual: [400, 118, 399][i], band: b, inBand: i === 1, meanMs: 20 }));
    const ask = (async () => ({ rows })) as unknown as Ask;
    const api = fakeApi();
    wrap(api, <PredictQuestion problem={problem} terms={[]} ask={ask} />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByRole("heading", { name: "Explain it back" });
    expect(rows.map(farOff)).toEqual([true, false, true]);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "It queues." } });
    fireEvent.click(screen.getByRole("button", { name: "Check my explanation" }));
    await screen.findByRole("list", { name: "Points" });
    expect(api.explain.mock.calls[0][0]).toMatchObject({ trigger: "prediction_missed", design: { graph: problem.start }, prediction: { op: problem.predict!.op, p99Ms: 50 } });
  });

  it("stays shut when only a later load was missed: the server judges the main one", async () => {
    const problem = publicProblem(loadProblem("p99-is-not-the-mean")) as Problem;
    const rows = problem.predict!.bands.map((b, i) => ({ testCase: b.testCase, label: b.testCase, guess: 50, actual: [52, 118, 399][i], band: b, inBand: i === 0, meanMs: 20 }));
    wrap(fakeApi(), <PredictQuestion problem={problem} terms={[]} ask={(async () => ({ rows })) as unknown as Ask} />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByRole("region", { name: "How close you were" });
    expect(screen.queryByRole("heading", { name: "Explain it back" })).toBeNull();
  });
});

describe("tutor api", () => {
  it("posts to the routes and turns an error body into its code", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ error: "daily_limit", message: "used up" }), { status: 429 }));
    const api = createTutorApi(f as unknown as typeof fetch);
    await expect(api.start("p")).rejects.toMatchObject({ code: "daily_limit", status: 429 });
    expect(f).toHaveBeenCalledWith("/api/tutor/start", expect.objectContaining({ method: "POST", body: JSON.stringify({ problemId: "p" }) }));
    await waitFor(() => expect(f).toHaveBeenCalledTimes(1));
  });
});
