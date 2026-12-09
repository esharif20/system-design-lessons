import { describe, expect, it, vi } from "vitest";
import { ApiFailure } from "@/src/auth/errors";
import { loadScenario } from "@/src/content";
import { reveal, type RevealDeps } from "./reveal";

const id = "ddia-1e.1.home-timeline";
const deps = (over: Partial<RevealDeps> = {}): RevealDeps => ({
  userId: null,
  scenario: loadScenario,
  submittedSession: vi.fn(async () => ({ scenarioId: id })),
  ...over,
});

describe("reveal", () => {
  it("gives a signed-out visitor the references, no session needed", async () => {
    const d = deps();
    const r = await reveal(d, id);
    expect(r.references.length).toBeGreaterThan(0);
    expect(d.submittedSession).not.toHaveBeenCalled();
  });
  it("checks a named session for a signed-in user", async () => {
    const d = deps({ userId: "u1" });
    expect((await reveal(d, id, "s1")).references.length).toBeGreaterThan(0);
    expect(d.submittedSession).toHaveBeenCalledWith("u1", "s1");
  });
  it("refuses an unsubmitted session (the server's own error passes through)", async () => {
    const d = deps({ userId: "u1", submittedSession: async () => { throw new ApiFailure("bad_request", "Submit your design first."); } });
    await expect(reveal(d, id, "s1")).rejects.toMatchObject({ code: "bad_request" });
  });
  it("refuses a session for another scenario and a session without sign-in", async () => {
    await expect(reveal(deps({ userId: "u1", submittedSession: async () => ({ scenarioId: "x.1.y" }) }), id, "s1")).rejects.toMatchObject({ code: "not_found" });
    await expect(reveal(deps(), id, "s1")).rejects.toMatchObject({ code: "auth_required" });
  });
});
