// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { loadScenario } from "@/src/content";
import { ScenarioShell } from "./ScenarioShell";
import { toView } from "./view";

vi.mock("server-only", () => ({}));
afterEach(cleanup);

it("keeps the Interview and Build switch in the header at every step before the board", () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  window.matchMedia = ((q: string) => ({ matches: q.includes("reduce"), addEventListener() {}, removeEventListener() {} })) as never;
  render(<ScenarioShell scenario={toView(loadScenario("slice.video-streaming.play-position.mid"))} />);
  const href = () => within(within(screen.getByRole("banner")).getByRole("navigation", { name: "Mode" })).getByRole("link", { name: "Build" }).getAttribute("href");
  expect(href()).toContain("/practice/slices/video-streaming/play-position?level=mid");
  expect(href()).toContain("mode=build");
  expect(screen.getByRole("region", { name: "Brief" }).className).toContain("max-height:960px");
  fireEvent.click(screen.getByRole("button", { name: "Start the clock" }));
  expect(href()).toContain("mode=build");
  expect(screen.getByLabelText("Time left")).toBeTruthy();
});
