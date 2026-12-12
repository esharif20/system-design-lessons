// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lessonsFor } from "@/src/explainer/data";
import { loadProblems } from "@/src/problems/load";
import { catalogue, problemPage } from "@/src/practice/data";
import { STORE_KEY } from "@/src/progress/store";
import type { AttemptInput } from "@/src/progress/types";
import { VIEW_KEY } from "@/src/practice/cards/view";

// Next's hook follows history.replaceState; outside the router this stands in for that.
vi.mock("next/navigation", () => {
  const listeners = new Set<() => void>();
  const replace = window.history.replaceState.bind(window.history);
  window.history.replaceState = (...args) => {
    replace(...args);
    listeners.forEach((l) => l());
  };
  const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
  return { useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search)) };
});

const { patterns, problems } = catalogue();
const old: AttemptInput = { id: "attempt-0001", itemKind: "problem", itemId: "one-database-melts", patternIds: ["P3"], seed: 0, passed: true, ms: 1000, createdAt: "2026-12-01T10:00:00.000Z" };
const json = (body: unknown) => new Response(JSON.stringify(body));

// The client caches the sign-in answer for a visit, so each test loads the page afresh.
async function open(signedIn = false, query = "", view = "list") {
  window.localStorage.setItem(VIEW_KEY, view);
  vi.resetModules();
  window.history.replaceState(null, "", `/practice${query}`);
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => json(url === "/api/me" ? { signedIn, owner: false } : { mastery: [], sent: init?.body }));
  vi.stubGlobal("fetch", fetchMock);
  const { default: PracticePage } = await import("./page");
  render(<PracticePage />);
  await within(screen.getByRole("region", { name: "Up next" })).findByRole("link");
  return fetchMock;
}

const upNext = () => screen.getByRole("region", { name: "Up next" });
const table = () => screen.getByRole("table");
const listed = () => within(table()).queryAllByRole("link").map((a) => a.getAttribute("href")!.split("?")[0].replace("/practice/", ""));
const rowOf = (id: string) => within(table()).getByRole("link", { name: new RegExp(problems.find((p) => p.id === id)!.title) }).closest("tr")!;
const chip = (group: string, name: RegExp) => within(screen.getByRole("group", { name: group })).getByRole("button", { name });

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe("/practice", () => {
  it("offers a newcomer the warm-up, with no scores and no database read", async () => {
    const fetchMock = await open();
    expect(upNext().textContent).toContain("A warm-up to start with");
    expect(within(upNext()).getByRole("link").getAttribute("href")).toBe("/practice/p99-is-not-the-mean");
    expect(upNext().textContent).toContain(`of ${problems.length}`);
    expect(document.body.textContent).not.toContain("%");
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual(["/api/me"]);
  });

  it("lists every problem with a status, and the due one carries a fresh variant", async () => {
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ anon: [old], failed: { "one-database-melts": false, "scale-up-or-out": true } }));
    window.localStorage.setItem("sdm:practice", JSON.stringify({ solved: ["p99-is-not-the-mean"], seen: { "p99-is-not-the-mean": [problems.find((p) => p.id === "p99-is-not-the-mean")!.approaches[0]] } }));
    await open();
    expect(listed().sort()).toEqual(problems.map((p) => p.id).sort());
    expect(upNext().textContent).toMatch(/You last practised this \d+ days ago/);
    expect(within(upNext()).getByRole("link").getAttribute("href")).toBe("/practice/one-database-melts?seed=1");
    expect(rowOf("one-database-melts").textContent).toContain("Due");
    expect(rowOf("scale-up-or-out").textContent).toContain("Tried");
    expect(rowOf("p99-is-not-the-mean").textContent).toContain("Solved");
    expect(rowOf("p99-is-not-the-mean").textContent).toContain("1 of 2");
    expect(rowOf("celebrity-timeline").textContent).toContain("New");
    // Due, and still counted as solved in the totals and on the path.
    expect(upNext().textContent).toContain(`2 of ${problems.length}`);
    expect(screen.getByRole("button", { name: /^Caching/ }).textContent).toContain("1 of 1 solved");
  });

  it("shows a card for each problem, with its drawing, status and the up next outline", async () => {
    window.localStorage.setItem("sdm:practice", JSON.stringify({ solved: ["p99-is-not-the-mean"], seen: {} }));
    await open(false, "", "cards");
    const cards = () => within(screen.getByRole("list", { name: "Problem cards" })).getAllByRole("link");
    const card = (id: string) => cards().find((a) => a.getAttribute("href") === `/practice/${id}`)!;
    expect(screen.queryByRole("table")).toBeNull();
    expect(cards()).toHaveLength(problems.length);
    for (const c of cards()) expect(c.querySelectorAll("svg path").length).toBeGreaterThan(1);
    expect(card("p99-is-not-the-mean").textContent).toContain("Solved");
    expect(card("celebrity-timeline").textContent).toContain("New");
    const next = within(upNext()).getByRole("link").getAttribute("href");
    expect(cards().filter((a) => a.getAttribute("aria-current") === "step").map((a) => a.getAttribute("href"))).toEqual([next]);
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(listed()).toHaveLength(problems.length);
    expect(window.localStorage.getItem(VIEW_KEY)).toBe("list");
  });

  it("shows each interview slice as a real system, ticked once any level of it passes", async () => {
    const round: AttemptInput = { ...old, id: "attempt-0002", itemKind: "slice", itemId: "slice.ticketing.event-page.mid@2", patternIds: [] };
    window.localStorage.setItem(STORE_KEY, JSON.stringify({ anon: [round], failed: { [round.itemId]: false, "slice.video-streaming.play-position.senior": true } }));
    await open(false, "", "cards");
    const row = screen.getByRole("region", { name: "Real systems" });
    const card = (path: string) => within(row).getByRole("link", { name: new RegExp(path) });
    const ticket = card("Event page under a rush");
    const play = card("Play and resume");
    expect(ticket.getAttribute("href")).toBe("/practice/slices/ticketing/event-page");
    expect(ticket.textContent).toContain("Ticketing");
    expect(ticket.textContent).toContain("Solved");
    expect(play.textContent).toContain("Tried");
    // The outline goes on one card: the first in the row not yet solved.
    const outlined = within(row).getAllByRole("link").filter((a) => a.getAttribute("aria-current") === "step");
    expect(outlined).toHaveLength(1);
    expect(outlined[0].textContent).not.toContain("Solved");
    expect(ticket.querySelectorAll("svg path").length).toBeGreaterThan(1);
  });

  it("filters by chip and keeps the choice in the URL", async () => {
    await open();
    fireEvent.click(chip("Tier", /^Warm-up/));
    expect(window.location.search).toBe("?tier=warmup");
    expect(listed().sort()).toEqual(problems.filter((p) => p.tier === "warmup").map((p) => p.id).sort());
    // Counts follow the other filters.
    expect(chip("Format", /^Predict/).textContent).toContain("1");
    fireEvent.click(chip("Tier", /^Warm-up/));
    expect(window.location.search).toBe("");
    expect(listed()).toHaveLength(problems.length);
  });

  it("starts from the URL's filters", async () => {
    await open(false, "?format=predict");
    expect(listed()).toEqual(problems.filter((p) => p.format === "predict").map((p) => p.id));
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(listed()).toHaveLength(problems.length);
  });

  it("filters from the pattern path, folds patterns with no problems and links lessons", async () => {
    await open();
    const path = screen.getByRole("region", { name: "Patterns" });
    fireEvent.click(within(path).getByRole("button", { name: /^Caching/ }));
    expect(listed()).toEqual(problems.filter((p) => p.pattern === "P3").map((p) => p.id));
    const empty = patterns.filter((p) => !problems.some((x) => x.pattern === p.id)).length;
    expect(path.querySelector("summary")!.textContent).toBe(`${empty} more patterns coming soon`);
    for (const p of patterns) {
      const first = lessonsFor(p.id)[0];
      if (!first) continue;
      expect(within(path).getByRole("link", { name: `Learn ${p.title} in chapter ${first.chapter}: ${first.title}`, hidden: true }).getAttribute("href")).toBe(first.href);
    }
  });

  it("keeps the filters in a sheet on phones", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    const sheet = screen.getByRole("dialog", { name: "Filters" });
    fireEvent.click(within(sheet).getByRole("button", { name: /^Core/ }));
    fireEvent.click(within(sheet).getByRole("button", { name: /^Show \d+ problems$/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(window.location.search).toBe("?tier=core");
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

  it("keeps the capstones", async () => {
    await open();
    expect(within(screen.getByRole("region", { name: "Capstones" })).getAllByRole("link").length).toBeGreaterThan(0);
  });

  it("never sends a PDF page number to the browser", () => {
    for (const p of problems) expect(JSON.stringify(problemPage(p.id))).not.toContain('"page":');
    expect(problemPage("no-such-problem")).toBeNull();
  });
});

describe("every format plays", () => {
  it("lists every problem, count-graded ones included, each with a page", () => {
    const ids = new Set(problems.map((p) => p.id));
    for (const p of loadProblems()) {
      expect(ids.has(p.id)).toBe(true);
      expect(problemPage(p.id)).not.toBeNull();
    }
  });
});
