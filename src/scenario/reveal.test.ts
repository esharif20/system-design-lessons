import { describe, expect, it, vi } from "vitest";
import { ApiFailure } from "@/src/auth/errors";
import { loadScenario } from "@/src/content";
import { createScenarioApi } from "./api";
import { reveal, revealId, type RevealDeps } from "./reveal";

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
  it("is a 404, not a 500, for a variant or slug that does not exist (GH-89 review #4)", async () => {
    for (const bad of [`${id}@99`, `${id}%4099`, `${id}%E0%A4`, "ddia-1e.1.no-such-scenario", "ddia-1e.1.llm-latency-budget@0"]) {
      await expect(reveal(deps(), bad), bad).rejects.toMatchObject({ code: "not_found" });
    }
  });
  it.each([id, `${id}@3`, "slice.url-shortener.redirect-storm.mid", "slice.url-shortener.redirect-storm.staff@2"])("opens %s by the path the page calls", async (want) => {
    let path = "";
    const f = async (url: string) => { path = url; return new Response("{}"); };
    await createScenarioApi(f as unknown as typeof fetch).reveal(want);
    const [, , book, chapter, scenario] = path.split("/");
    expect(revealId(book, chapter, scenario)).toBe(want);
    expect((await reveal(deps(), revealId(book, chapter, scenario))).references.length).toBeGreaterThan(0);
  });
  it("opens a real variant, percent-encoded or not", async () => {
    await expect(reveal(deps(), `${id}%403`)).resolves.toHaveProperty("references");
    await expect(reveal(deps(), `${id}@3`)).resolves.toHaveProperty("references");
  });
});
