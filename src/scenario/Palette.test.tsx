// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { COMPONENT_TYPES, type ComponentType } from "@/src/contracts/components";
import { DRAG_TYPE, GROUPS, groupedPalette, Palette } from "./Palette";
import { TYPE_LABEL } from "./componentMeta";

afterEach(cleanup);
const SIX: ComponentType[] = ["client", "load_balancer", "app_server", "cache", "database", "queue"];

describe("palette groups", () => {
  it("every type sits in exactly one group", () => {
    const all = GROUPS.flatMap((g) => g.types);
    expect([...all].sort()).toEqual([...COMPONENT_TYPES].sort());
    expect(new Set(all).size).toBe(all.length);
  });

  it("shows every type even when the scenario lists six, its own first within a group", () => {
    const groups = groupedPalette(SIX);
    expect(groups.flatMap((g) => g.types)).toHaveLength(COMPONENT_TYPES.length);
    expect(groups.find((g) => g.id === "storage")!.types.slice(0, 2)).toEqual(["cache", "database"]);
  });

  it("search matches labels and aliases, and drops empty groups", () => {
    expect(groupedPalette(SIX, "s3").flatMap((g) => g.types)).toEqual(["object_store"]);
    expect(groupedPalette(SIX, "429").flatMap((g) => g.types)).toEqual(["rate_limiter"]);
    expect(groupedPalette(SIX, "CDN").map((g) => g.id)).toEqual(["edge"]);
    expect(groupedPalette(SIX, "zzz")).toEqual([]);
  });
});

describe("Palette", () => {
  it("desktop: sentence-case group headings, search, and every part addable by click or keyboard", () => {
    const onAdd = vi.fn();
    render(<Palette palette={SIX} onAdd={onAdd} />);
    const bar = screen.getByRole("navigation", { name: "Component bar" });
    expect(within(bar).getAllByRole("heading").map((h) => h.textContent)).toEqual(GROUPS.map((g) => g.label));
    expect(within(bar).getAllByRole("button")).toHaveLength(COMPONENT_TYPES.length);
    within(bar).getByRole("button", { name: "CDN" }).click();
    expect(onAdd).toHaveBeenCalledWith("cdn");
    // Native buttons: Enter and Space fire click, so keyboard adds work without extra handlers.
    expect(within(bar).getByRole("button", { name: "Worker" }).tagName).toBe("BUTTON");
  });

  it("filters as you type and says so when nothing matches", () => {
    render(<Palette palette={SIX} onAdd={() => {}} />);
    const search = screen.getByRole("searchbox", { name: "Find a component" });
    fireEvent.change(search, { target: { value: "search" } });
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([TYPE_LABEL.search_index]);
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByText(/Nothing matches/)).toBeTruthy();
  });

  it("drag carries the type", () => {
    render(<Palette palette={SIX} onAdd={() => {}} />);
    const setData = vi.fn();
    fireEvent.dragStart(screen.getByRole("button", { name: "Object store" }), { dataTransfer: { setData } });
    expect(setData).toHaveBeenCalledWith(DRAG_TYPE, "object_store");
  });

  it("phone sheet: group tabs narrow the list; All shows every group", () => {
    render(<Palette sheet palette={SIX} onAdd={() => {}} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["All", ...GROUPS.map((g) => g.label)]);
    expect(screen.getByRole("tabpanel").querySelectorAll("button")).toHaveLength(COMPONENT_TYPES.length);
    fireEvent.click(screen.getByRole("tab", { name: "Edge" }));
    expect(screen.getByRole("tab", { name: "Edge" }).getAttribute("aria-selected")).toBe("true");
    expect([...screen.getByRole("tabpanel").querySelectorAll("button")].map((b) => b.textContent)).toEqual(GROUPS.find((g) => g.id === "edge")!.types.map((t) => TYPE_LABEL[t]));
  });

  it("tablet rail: icon buttons named for screen readers and tooltips, grouped", () => {
    render(<Palette rail palette={SIX} onAdd={() => {}} />);
    expect(screen.getAllByRole("group")).toHaveLength(GROUPS.length);
    const b = screen.getByRole("button", { name: "Rate limiter" });
    expect(b.getAttribute("title")).toBe("Rate limiter");
  });
});
