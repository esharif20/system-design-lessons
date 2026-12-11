// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScenarioApiError, type ScenarioApi } from "./api";
import { FollowUps, withQuestions } from "./InterviewerAsks";
import { MissedFacts, MissedList } from "./MissedFacts";

afterEach(cleanup);
const qs = [{ id: "a", text: "Your cache reached 90%. What next?", level: "mid" as const }, { id: "b", text: "Why a queue?", level: "senior" as const }];

describe("missed facts", () => {
  it("groups facts by kind with the assumption to state", () => {
    render(<MissedList missed={[{ id: "x", topic: "peak load", tag: "scale", assume: "Assume 3x." }, { id: "y", topic: "latency", tag: "nfr", assume: "Assume 150 ms." }]} />);
    const groups = screen.getAllByRole("region").map((r) => r.getAttribute("aria-label"));
    expect(groups).toEqual(["How well it must do it", "How big it is"]);
    expect(screen.getByText(/Assume 3x\./)).toBeTruthy();
  });

  it("fetches with the session, and stays away when the server refuses", async () => {
    const api = { missed: vi.fn(async () => ({ missed: [] })) } as unknown as ScenarioApi;
    render(<MissedFacts api={api} ensureSession={async () => "s1"} />);
    await screen.findByText("You asked about every fact that matters.");
    expect(api.missed).toHaveBeenCalledWith("s1");
    cleanup();
    const { container } = render(<MissedFacts api={api} ensureSession={async () => { throw new Error("signed out"); }} />);
    await waitFor(() => expect(container.textContent).toBe(""));
  });
});

describe("interviewer follow-ups", () => {
  it("adds each question once, under the notes, within the limit", () => {
    const once = withQuestions("My notes.", qs);
    expect(once).toBe("My notes.\n\n**Interviewer:** Your cache reached 90%. What next?\n\n\n\n**Interviewer:** Why a queue?\n\n");
    expect(withQuestions(once, qs)).toBe(once);
    expect(withQuestions("", qs.slice(1))).toBe("**Interviewer:** Why a queue?\n\n");
  });

  it("asks once for the design as it stands and puts the questions in the notes on request", async () => {
    const api = { followUps: vi.fn(async () => ({ questions: qs })) } as unknown as ScenarioApi;
    const onNotes = vi.fn();
    const design = { graph: { version: 1 as const, nodes: [], edges: [] } };
    const { rerender } = render(<FollowUps api={api} ensureSession={async () => "s1"} design={design} notes="" onNotes={onNotes} />);
    await screen.findByText("Why a queue?");
    rerender(<FollowUps api={api} ensureSession={async () => "s1"} design={{ ...design }} notes="" onNotes={onNotes} />);
    expect(api.followUps).toHaveBeenCalledTimes(1);
    expect(api.followUps).toHaveBeenCalledWith("s1", design);
    fireEvent.click(screen.getByRole("button", { name: "Answer in my notes" }));
    expect(onNotes.mock.calls[0][0]).toContain("**Interviewer:** Why a queue?");
  });
  it("ends Clarify and asks again when the server says it is too early", async () => {
    const followUps = vi.fn().mockRejectedValueOnce(new ScenarioApiError("too_early", "", 409)).mockResolvedValue({ questions: qs });
    const api = { followUps, missed: vi.fn(async () => ({ missed: [] })) } as unknown as ScenarioApi;
    render(<FollowUps api={api} ensureSession={async () => "s1"} design={{}} notes="" onNotes={vi.fn()} />);
    await screen.findByText("Why a queue?");
    expect(api.missed).toHaveBeenCalledWith("s1");
    expect(followUps).toHaveBeenCalledTimes(2);
  });
});
