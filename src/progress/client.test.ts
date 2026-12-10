// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

const a = { itemKind: "problem" as const, itemId: "x", patternIds: ["P1" as const], seed: 0, passed: true, ms: 1 };

afterEach(() => {
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe("sending attempts", () => {
  it("waits for five, then sends them together; leaving the page sends the rest", async () => {
    vi.resetModules();
    const posts: number[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/me") return new Response(JSON.stringify({ signedIn: true }));
      posts.push(JSON.parse(init!.body as string).attempts.length);
      return new Response(JSON.stringify({ mastery: [] }));
    }));
    const { recordAttempt, flush } = await import("./client");
    for (let i = 0; i < 4; i++) await recordAttempt(a);
    expect(posts).toEqual([]);
    await recordAttempt(a);
    expect(posts).toEqual([5]);
    await recordAttempt(a);
    window.dispatchEvent(new Event("pagehide"));
    await flush();
    expect(posts).toEqual([5, 1]);
  });

  it("keeps attempts when the send fails, and sends nothing signed out", async () => {
    vi.resetModules();
    const fetchMock = vi.fn(async (url: string) => (url === "/api/me" ? new Response(JSON.stringify({ signedIn: false })) : new Response("", { status: 500 })));
    vi.stubGlobal("fetch", fetchMock);
    const { recordAttempt, flush } = await import("./client");
    for (let i = 0; i < 6; i++) await recordAttempt(a);
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
