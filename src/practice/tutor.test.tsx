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

vi.mock("./progressStub", async (orig) => ({ ...(await orig<typeof import("./progressStub")>()), recordAttempt: vi.fn(async () => {}) }));

const graph = { version: 1 as const, nodes: [{ id: "a", type: "app_server" as const, profile: "generic", params: {} }], edges: [] };

function fakeApi(over: Partial<TutorApi> = {}) {
  let rung = 0;
  const base = {
    start: vi.fn(async () => ({ sessionId: "s1", remainingToday: 4 })),
    hint: vi.fn(async (b: TutorHintRequest): Promise<TutorHintResponse> => {
      rung = b.showMe ? 5 : rung + 1;
      return { rung: rung as TutorHintResponse["rung"], hintMd: `Hint at rung ${rung}.`, ceiling: 2, hintsLeft: 6 - rung, cites: [{ book: "ddia-1e", chapter: 1, section: "Describing Performance" }] };
    }),
    explain: vi.fn(async (_b: unknown) => ({ points: [{ point: "Queues grow near capacity", covered: true }, { point: "The mean hides the tail", covered: false }], nudgeMd: "What happens to the slowest requests?" })),
  };
  return { ...base, ...over } as typeof base;
}
const wrap = (api: TutorApi, node: ReactNode) => render(<TutorProvider problemId="p" api={api}>{node}</TutorProvider>);

afterEach(cleanup);

describe("I'm stuck", () => {
  it("climbs one rung at a time to the ceiling, and gives rung 5 only through Show me", async () => {
    const api = fakeApi();
    wrap(api, <StuckButton problemId="p" design={() => ({ graph })} runs={1} terms={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "I’m stuck" }));
    await screen.findByText("Hint at rung 1.");
    expect(screen.getByText("Where to look")).toBeTruthy();
    expect(screen.getByText(/Hint 1 of 2 · 5 left/)).toBeTruthy();
    expect(screen.getByText("DDIA 1e, ch. 1, Describing Performance")).toBeTruthy();
    expect(api.hint.mock.calls[0][0]).toEqual({ sessionId: "s1", problemId: "p", design: { graph }, runs: 1 });

    fireEvent.click(screen.getByRole("button", { name: "Another hint" }));
    await screen.findByText("Hint at rung 2.");
    expect((screen.getByRole("button", { name: "Another hint" }) as HTMLButtonElement).disabled).toBe(true); // at the ceiling
    expect(screen.getByText(/as far as the hints go/)).toBeTruthy();
    expect(api.hint.mock.calls.every((c) => !c[0].showMe)).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Show me the approach" }));
    await screen.findByText("Hint at rung 5.");
    expect(api.hint.mock.calls[2][0].showMe).toBe(true);
    expect(screen.queryByRole("button", { name: /hint|Show me/ })).toBeNull();
    expect(api.start).toHaveBeenCalledTimes(1); // one session for the attempt
  });

  it("asks for a design before calling the tutor", async () => {
    const api = fakeApi();
    wrap(api, <StuckButton problemId="p" design={() => null} runs={0} terms={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "I’m stuck" }));
    await screen.findByText(/Put something on the board first/);
    expect(api.start).not.toHaveBeenCalled();
  });

  it("explains sign-in to a signed-out learner, and access to one without it", async () => {
    const out = fakeApi({ start: vi.fn(async () => { throw new ScenarioApiError("auth_required", "", 401); }) });
    wrap(out, <StuckButton problemId="p" design={() => ({ graph })} runs={0} terms={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "I’m stuck" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("The tutor needs a sign-in");
    expect(within(alert).getByRole("button", { name: "Sign in with GitHub" })).toBeTruthy();
    cleanup();
    const owner = fakeApi({ start: vi.fn(async () => { throw new ScenarioApiError("owner_only", "", 403); }) });
    wrap(owner, <ExplainBack problemId="p" trigger="solved" terms={[]} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Because." } });
    fireEvent.click(screen.getByRole("button", { name: "Check my explanation" }));
    expect((await screen.findByRole("alert")).textContent).toContain("not open to this account");
  });

  it("is not offered outside a tutor provider", () => {
    const { container } = render(<StuckButton problemId="p" design={() => ({ graph })} runs={0} terms={[]} />);
    expect(container.innerHTML).toBe("");
  });
});

describe("explain it back", () => {
  it("shows the points covered and a nudge, never a score", async () => {
    const api = fakeApi();
    wrap(api, <ExplainBack problemId="p" trigger="prediction_missed" terms={[]} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "  Requests queue up near capacity.  " } });
    fireEvent.click(screen.getByRole("button", { name: "Check my explanation" }));
    const points = await screen.findByRole("list", { name: "Points" });
    expect(within(points).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["✓Queues grow near capacity: covered", "○The mean hides the tail: not yet"]);
    expect(screen.getByText("What happens to the slowest requests?")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/score|\d+ ?%|\d+\/\d+ points/i);
    expect(api.explain.mock.calls[0][0]).toEqual({ sessionId: "s1", problemId: "p", trigger: "prediction_missed", text: "Requests queue up near capacity." });
  });

  it("opens after a prediction more than three times off", async () => {
    const problem = publicProblem(loadProblem("p99-is-not-the-mean")) as Problem;
    const rows = problem.predict!.bands.map((b, i) => ({ testCase: b.testCase, label: b.testCase, guess: 50, actual: [52, 118, 399][i], band: b, inBand: i === 0, meanMs: 20 }));
    const ask = (async () => ({ rows })) as unknown as Ask;
    wrap(fakeApi(), <PredictQuestion problem={problem} terms={[]} ask={ask} />);
    fireEvent.click(screen.getByRole("button", { name: "Run" }));
    await screen.findByRole("heading", { name: "Explain it back" });
    expect(screen.getByText(/long way off/)).toBeTruthy();
    expect(rows.map(farOff)).toEqual([false, false, true]);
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
