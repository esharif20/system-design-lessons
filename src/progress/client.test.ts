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

describe("sending attempts: review findings", () => {
  it("drops an attempt the server refuses and still sends the rest", async () => {
    vi.resetModules();
    const accepted: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/me") return new Response(JSON.stringify({ signedIn: true }));
      const { attempts } = JSON.parse(init!.body as string) as { attempts: { itemId: string }[] };
      if (attempts.some((x) => x.itemId === "bad")) return new Response("{}", { status: 400 });
      accepted.push(...attempts.map((x) => x.itemId));
      return new Response(JSON.stringify({ mastery: [] }));
    }));
    const { recordAttempt, flush } = await import("./client");
    await recordAttempt({ ...a, itemId: "bad" });
    for (const itemId of ["b", "c", "d", "e"]) await recordAttempt({ ...a, itemId });
    await flush();
    expect(accepted.sort()).toEqual(["b", "c", "d", "e"]);
    expect(JSON.parse(window.localStorage.getItem("sdm:progress")!).pending).toEqual([]);
  });

  it("keeps the time spent inside what the server accepts", async () => {
    vi.resetModules();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ signedIn: false }))));
    const { recordAttempt } = await import("./client");
    await recordAttempt({ ...a, ms: 200_000_000.4 });
    expect(JSON.parse(window.localStorage.getItem("sdm:progress")!).anon[0].ms).toBe(86_400_000);
  });
});
