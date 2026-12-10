// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import { DesignGraph } from "@/src/contracts";
import { analyse, monteCarlo } from "@/src/sim";
import { RunResults } from "./RunResults";

afterEach(cleanup);
const scenario = loadScenario("ddia-1e.1.home-timeline");
const tc = scenario.testCases[0];
const hybrid = scenario.referenceSolutions.find((r) => r.id === "hybrid")!.graph;

describe("the run header is honest about the board", () => {
  it("shows a green pass for a design that serves every request", () => {
    const mine = analyse(hybrid, tc);
    expect(mine.invariants.every((i) => i.pass)).toBe(true);
    render(<RunResults mine={mine} refs={[]} testCaseLabel={tc.label} checks={tc.invariants} />);
    expect(screen.getByText(/Passed: \d of \d checks/)).toBeTruthy();
    expect(screen.queryByLabelText("Problems on your board")).toBeNull();
  });
  it("never shows Passed while a request reaches nothing that can serve it", () => {
    // Every check passes, but the warning says a request stopped short: the header must not be green.
    const mine = { ...analyse(hybrid, tc), warnings: ["unserved: home_timeline stops at lb: nothing behind it can serve home_timeline"] };
    const { container } = render(<RunResults mine={mine} refs={[]} testCaseLabel={tc.label} checks={tc.invariants} />);
    expect(container.textContent).not.toMatch(/Passed: \d/);
    expect(screen.getByText(/Not passed: a request never reached anything that can serve it/)).toBeTruthy();
  });
  it("names the stopping point and the board's stray shapes in the person's own words", () => {
    const g = DesignGraph.parse({ version: 1, nodes: [{ id: "c", type: "client", profile: "browser" }, { id: "lb1", type: "load_balancer", profile: "generic" }], edges: [{ id: "e", from: "c", to: "lb1" }] });
    const mine = analyse(g, tc);
    render(<RunResults mine={mine} refs={[]} testCaseLabel={tc.label} checks={tc.invariants} labelOf={(id) => (id === "lb1" ? "Load balancer" : "Client")} boardWarnings={["Ignored a rectangle that is not a component (doodle)."]} />);
    const list = screen.getByLabelText("Problems on your board");
    expect(list.textContent).toContain("home_timeline stops at Load balancer: nothing behind it can serve home_timeline");
    expect(list.textContent).toContain("Ignored a rectangle that is not a component (doodle).");
    expect(screen.getByText(/Not passed: requests never reached/)).toBeTruthy();
  });
});

describe("a latency check with nothing served", () => {
  const g = DesignGraph.parse({ version: 1, nodes: [{ id: "c", type: "client", profile: "browser" }, { id: "lb1", type: "load_balancer", profile: "generic" }], edges: [{ id: "e", from: "c", to: "lb1" }] });
  // The Run screen takes medians across Monte Carlo runs, which re-grades the checks (GH-51).
  const mine = monteCarlo(g, tc, { runs: 3, maxRequests: 500 });
  it("is never graded as passed, here or in code grading", () => {
    expect(mine.invariants.every((i) => !i.pass)).toBe(true);
  });
  it("says it was not measured and shows no Passed", () => {
    render(<RunResults mine={mine} refs={[]} testCaseLabel={tc.label} checks={tc.invariants} />);
    const list = screen.getByRole("list", { name: "Test case checks" });
    expect(list.textContent).toContain("Not measured: no request was served");
    expect(list.textContent).not.toContain("Passed");
  });
});
