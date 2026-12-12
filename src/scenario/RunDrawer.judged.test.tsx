// @vitest-environment jsdom
// The Run step tells a learner whether the board passes, so it has to agree with the grade.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadScenario } from "@/src/content";
import { createHandler, type WorkerRequest } from "@/src/sim/worker";
import { RunDrawer } from "./RunDrawer";
import { toView } from "./view";

const handle = createHandler();
vi.mock("./simClient", () => ({
  createSimClient: () => ({
    run: async (r: WorkerRequest) => {
      const out = handle(r);
      if ("error" in out) throw new Error(out.error);
      return out;
    },
    dispose() {},
  }),
}));
// The replay draws with observers jsdom does not have; what changed is judged in the list.
vi.mock("./BreakReplay", () => ({ BreakReplay: () => null }));
beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

// A model answer near its budget: the typical run is inside it, the median of runs with drawn prices is not.
const s = loadScenario("slice.player-profiles.launch-night.mid");
const best = s.referenceSolutions.find((r) => r.id === "full-design")!.graph;
const ran = async () => {
  render(<RunDrawer scenario={toView(s)} graph={best} onBottleneck={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: "Run my design" }));
  fireEvent.click(await screen.findByRole("button", { name: /skip/i }));
  await waitFor(() => expect(screen.getByRole("list", { name: "Test case checks" })).toBeTruthy(), { timeout: 60_000 });
};

describe("the Run step's checks", () => {
  it("passes a design that the grade passes", async () => {
    await ran();
    expect(screen.getByText(/Passed: \d+ of \d+ checks/)).toBeTruthy();
    expect(screen.queryByText("Failed")).toBeNull();
    expect(screen.getByText(/same run your grade uses/)).toBeTruthy();
  }, 90_000);

  it("judges a probe the same way, so a check does not change only because the way of judging did", async () => {
    await ran();
    fireEvent.click(screen.getByRole("button", { name: /Take the fast tier down/ }));
    const skip = await screen.findByRole("button", { name: /skip/i });
    fireEvent.click(skip);
    const changed = await screen.findByRole("list", { name: "Checks that changed" }, { timeout: 60_000 });
    expect(changed.textContent).toMatch(/p99 lookup/); // losing the cache is the lesson
    expect(changed.textContent).not.toMatch(/cost/); // the bill did not change
  }, 90_000);
});
