// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { STORE_KEY } from "@/src/progress/store";
import type { AttemptInput } from "@/src/progress/types";

const old: AttemptInput = { id: "attempt-0001", itemKind: "problem", itemId: "one-database-melts", patternIds: ["P3"], seed: 0, passed: true, ms: 1000, createdAt: "2026-12-01T10:00:00.000Z" };
const json = (body: unknown) => new Response(JSON.stringify(body));

// The client caches the sign-in answer for a visit, so each test loads the page afresh.
async function open(signedIn: boolean) {
  vi.resetModules();
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/me") return json({ signedIn, owner: false });
    return json({ mastery: [], sent: init?.body });
  });
  vi.stubGlobal("fetch", fetchMock);
  const { default: TodayPage } = await import("./page");
  render(<TodayPage />);
  await screen.findByRole("region", { name: "Next up" });
  return fetchMock;
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe("/today", () => {
  it("offers a newcomer one problem, with the reason and no percentages", async () => {
    const fetchMock = await open(false);
    expect(within(screen.getByRole("region", { name: "Next up" })).getAllByRole("link")).toHaveLength(1);
    expect(screen.getByText(/you're ready for/)).toBeTruthy();
    expect(screen.getByText(/Nothing is due/)).toBeTruthy();
    expect(document.body.textContent).not.toContain("%");
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/me"]); // signed out: no database
  });

  it("lists what is due from this browser's attempts, with a fresh variant", async () => {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ anon: [old] }));
    await open(false);
    const due = screen.getByRole("region", { name: "Due for review" });
    expect(within(due).getByRole("link").getAttribute("href")).toBe("/practice/one-database-melts?seed=1");
    expect(due.textContent).toMatch(/you last practised this \d+ days ago/);
  });

  it("offers to upload signed-out attempts on sign-in and sends them once", async () => {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ anon: [old] }));
    const fetchMock = await open(true);
    fireEvent.click(screen.getByRole("button", { name: "Add them to my account" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Add them to my account" })).toBeNull());
    const posts = fetchMock.mock.calls.filter((c) => c[1]?.method === "POST");
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0][1]!.body as string)).toEqual({ attempts: [old] });
  });
});
