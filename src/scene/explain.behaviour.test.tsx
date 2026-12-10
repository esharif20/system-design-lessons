// @vitest-environment jsdom
// Hover and explain (GH-56): the two tiers by pointer, keyboard and touch, and what dims.
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeExplain, DWELL_MS, liveFacts } from "./explain";
import { Scene } from "./Scene";
import type { Entity, Link, View } from "./types";

const ref = { book: "ddia-1e", chapter: 1, section: "Scalability" };
const entities: Entity[] = [
  { id: "users", kind: "crowd", at: [-1, 7], label: "Users", explain: { line: "People sending requests to the app", why: ["They make the load."], ref } },
  { id: "app", kind: "app_server", at: [4, 3], label: "App", explain: { line: "The program that answers each request", why: ["It runs the logic.", "It asks the database."], ref } },
  { id: "db", kind: "database", at: [12, 3], label: "Database", explain: { line: "Where the data is kept safely", why: ["It stores records."], ref } },
];
const links: Link[] = [
  { id: "in", from: "users", to: "app", ops: ["read"] },
  { id: "out", from: "app", to: "db", ops: ["read"] },
];
const view: View = {
  show: ["users", "app", "db"], ghost: [], links: { in: "active", out: "active" }, flows: [],
  util: { db: 0.4 }, flags: [], held: {}, tags: { users: "900 requests/s" },
};
const stage = (label = "step one") => <Scene entities={entities} links={links} view={view} focus={view.show} reduced paused={false} replay={0} maxPackets={8} label={label} />;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
});
afterEach(() => {
  act(() => closeExplain());
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const popover = () => document.querySelector(".scn-explain:last-of-type");
const block = (root: HTMLElement, id: string) => root.querySelector(`g[data-entity="${id}"]`)!;
const dimmed = (root: HTMLElement, id: string) => block(root, id).querySelector(":scope > .scn-dimmable")!.hasAttribute("data-dim");
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const mouse = { pointerType: "mouse" };
const line = () => popover()!.querySelector(".scn-explain-line")!.textContent;
const folded = () => popover()!.querySelector(".scn-explain-more")!.getAttribute("aria-hidden") === "true";

describe("hover and explain", () => {
  it("shows one line on hover, dims the rest, then opens the card after the dwell", () => {
    const { container } = render(stage());
    fireEvent.pointerEnter(block(container, "app"), mouse);
    expect(line()).toBe("The program that answers each request");
    expect(folded()).toBe(true);
    expect([dimmed(container, "app"), dimmed(container, "users"), dimmed(container, "db")]).toEqual([false, true, true]);
    const first = popover();
    wait(DWELL_MS);
    // The same card opens in place: no second card, so it cannot jump (owner's video, 10 Dec 2026).
    expect(popover()).toBe(first);
    expect(document.querySelectorAll("[role=tooltip]")).toHaveLength(1);
    expect(folded()).toBe(false);
    expect(popover()!.textContent).toContain("It asks the database.");
    expect(popover()!.textContent).toContain("DDIA 1e, ch. 1, Scalability");
  });

  it("closes when the pointer leaves the block", () => {
    const { container } = render(stage());
    fireEvent.pointerEnter(block(container, "app"), mouse);
    fireEvent.pointerLeave(block(container, "app"), mouse);
    wait(500);
    expect(dimmed(container, "users")).toBe(false);
  });

  it("is keyboard operable: focus shows the line, Enter opens, Escape closes", () => {
    const { getByRole, container } = render(stage());
    const hit = getByRole("button", { name: "About Database" });
    fireEvent.focus(hit);
    wait(DWELL_MS * 2);
    expect(hit.getAttribute("aria-expanded")).toBe("false");
    expect(line()).toBe("Where the data is kept safely");
    expect(folded()).toBe(true);
    fireEvent.click(hit, { detail: 0 });
    expect(hit.getAttribute("aria-expanded")).toBe("true");
    expect(folded()).toBe(false);
    expect(popover()!.textContent).toContain("40% busy");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(hit.getAttribute("aria-expanded")).toBe("false");
    expect(dimmed(container, "app")).toBe(false);
  });

  it("opens the card on a tap, and a tap outside closes it", () => {
    const { container, getByRole } = render(stage());
    fireEvent.pointerEnter(block(container, "users"), { pointerType: "touch" });
    fireEvent.click(block(container, "users"));
    fireEvent.pointerLeave(block(container, "users"), { pointerType: "touch" });
    wait(500);
    const hit = getByRole("button", { name: "About Users" });
    expect(hit.getAttribute("aria-expanded")).toBe("true");
    expect(popover()!.textContent).toContain("900 requests/s");
    fireEvent.pointerDown(document.body);
    expect(hit.getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps one card open across two stages, and a new step starts closed", () => {
    const two = render(<>{stage()}{stage()}</>);
    const [a, b] = two.getAllByRole("button", { name: "About App" });
    fireEvent.click(a);
    fireEvent.click(b);
    expect([a.getAttribute("aria-expanded"), b.getAttribute("aria-expanded")]).toEqual(["false", "true"]);
    two.rerender(<>{stage()}{stage("step two")}</>);
    expect(b.getAttribute("aria-expanded")).toBe("false");
  });

  it("quotes a block's chip rather than repeating how busy it is", () => {
    const chips = [{ id: "db", label: "Database busy", value: "40%", raw: 0.4, level: "ok" as const }];
    expect(liveFacts(entities[2], view, chips)).toEqual(["Database busy: 40%"]);
    expect(liveFacts(entities[1], view, chips)).toEqual([]);
  });
});
