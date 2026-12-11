// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadScenario } from "@/src/content";
import { VariantBar } from "./VariantBar";
import { toView } from "./view";

afterEach(cleanup);

describe("variant bar", () => {
  it("names the variant but none of its knob values", () => {
    const view = toView(loadScenario("ddia-1e.1.home-timeline@14"));
    expect(view.variant).toEqual({ baseId: "ddia-1e.1.home-timeline", seed: 14, count: 27 });
    const { container } = render(<VariantBar variant={view.variant} />);
    expect(container.textContent).toContain("Variant 14 of 27");
    expect(container.textContent).not.toMatch(/million|ms|followers/);
  });
  it("loads a different seed of the same scenario", () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, pathname: "/books/ddia-1e/ch01/home-timeline", assign });
    render(<VariantBar variant={{ baseId: "x", seed: 1, count: 27 }} />);
    fireEvent.click(screen.getByRole("button", { name: "Try another variant" }));
    expect(assign).toHaveBeenCalledOnce();
    const v = Number(new URL(assign.mock.calls[0][0], "http://x").searchParams.get("v"));
    expect(v).toBeGreaterThan(1);
    expect(v).toBeLessThanOrEqual(27);
    vi.unstubAllGlobals();
  });
  it("is absent for the authored scenario of a capstone without knobs", () => {
    const { container } = render(<VariantBar />);
    expect(container.textContent).toBe("");
  });
});
