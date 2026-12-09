import { describe, expect, it, vi } from "vitest";
import { createScenarioApi, describeError, ScenarioApiError } from "./api";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("scenario api client", () => {
  it("posts estimate values and returns the verdicts", async () => {
    const f = vi.fn(async () => json({ results: [{ id: "peak_read_rps", verdict: "ok" }] }));
    const api = createScenarioApi(f as unknown as typeof fetch);
    const r = await api.estimate("ddia-1e.1.home-timeline", { peak_read_rps: 6000 });
    expect(r.results[0].verdict).toBe("ok");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/estimate");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ scenarioId: "ddia-1e.1.home-timeline", values: { peak_read_rps: 6000 } });
  });

  it("starts a session and asks a question", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ sessionId: "s1", remainingToday: 2 }))
      .mockResolvedValueOnce(json({ answer: "About 75.", factIds: ["followers"] }));
    const api = createScenarioApi(f as unknown as typeof fetch);
    expect((await api.startSession("x")).sessionId).toBe("s1");
    expect((await api.clarify("s1", "How many followers?")).factIds).toEqual(["followers"]);
    expect(f.mock.calls[1][0]).toBe("/api/clarify");
  });

  it.each([
    ["auth_required", 401],
    ["daily_limit", 429],
    ["global_cap", 429],
    ["budget_exhausted", 503],
  ] as const)("throws %s with its code", async (code, status) => {
    const api = createScenarioApi((async () => json({ error: code, message: "no" }, status)) as unknown as typeof fetch);
    const err = await api.startSession("x").catch((e) => e);
    expect(err).toBeInstanceOf(ScenarioApiError);
    expect(err.code).toBe(code);
    expect(err.status).toBe(status);
  });

  it("maps an unknown or unparseable error to internal", async () => {
    const api = createScenarioApi((async () => new Response("<html>", { status: 500 })) as unknown as typeof fetch);
    expect((await api.grade("s").catch((e) => e)).code).toBe("internal");
  });

  it("reports a network failure as upstream_error", async () => {
    const api = createScenarioApi((async () => { throw new TypeError("offline"); }) as unknown as typeof fetch);
    const err = await api.estimate("x", {}).catch((e) => e);
    expect(err.code).toBe("upstream_error");
    expect(err.status).toBe(0);
  });

  it("has a plain message and a sign-in flag per limit state", () => {
    const e = (code: ConstructorParameters<typeof ScenarioApiError>[0]) => describeError(new ScenarioApiError(code, "m", 0));
    expect(e("auth_required").signIn).toBe(true);
    expect(e("daily_limit").title).toMatch(/today/);
    expect(e("global_cap").title).toMatch(/paused/);
    expect(e("budget_exhausted").title).toMatch(/month/);
    expect(describeError(new Error("x")).title).toMatch(/wrong/);
  });
});
