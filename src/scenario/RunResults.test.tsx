// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import { DesignGraph } from "@/src/contracts";
import { analyse, monteCarlo } from "@/src/sim";
import { formatGbp } from "@/src/contracts/money";
import { COST_NOTE, leadFor, RunResults, unpricedLine } from "./RunResults";
import { anyInView } from "./board";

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
  it("names the stopping point under Details, and the board's stray shapes in one muted line", () => {
    const g = DesignGraph.parse({ version: 1, nodes: [{ id: "c", type: "client", profile: "browser" }, { id: "lb1", type: "load_balancer", profile: "generic" }], edges: [{ id: "e", from: "c", to: "lb1" }] });
    const mine = analyse(g, tc);
    render(<RunResults mine={mine} refs={[]} testCaseLabel={tc.label} checks={tc.invariants} labelOf={(id) => (id === "lb1" ? "Load balancer" : "Client")} boardWarnings={["Ignored a rectangle that is not a component (doodle).", "Ignored an arrow with a loose end."]} />);
    const list = screen.getByLabelText("Problems on your board");
    expect(list.closest("details")).toBeTruthy();
    expect(list.textContent).toContain("home_timeline stops at Load balancer: nothing behind it can serve home_timeline");
    expect(list.textContent).not.toContain("doodle");
    expect(screen.getByLabelText("Ignored on your board").textContent).toBe("Not counted: Ignored a rectangle that is not a component (doodle); Ignored an arrow with a loose end.");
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

describe("a lone load balancer (GH-72)", () => {
  const g = DesignGraph.parse({ version: 1, nodes: [{ id: "c", type: "client", profile: "browser" }, { id: "lb1", type: "load_balancer", profile: "generic" }], edges: [{ id: "e", from: "c", to: "lb1" }] });
  const mine = monteCarlo(g, tc, { runs: 3, maxRequests: 500 });
  const label = (id: string) => (id === "lb1" ? "Load balancer" : "Client");

  it("leads with where requests stop and the one next step, and quotes no cost", () => {
    render(<RunResults mine={mine} refs={[]} testCaseLabel={tc.label} checks={tc.invariants} labelOf={label} />);
    const lead = screen.getByRole("group", { name: "What to do next" });
    const [why, step] = [...lead.querySelectorAll("p")].map((p) => p.textContent);
    expect(why).toMatch(/^Requests stop at Load balancer: nothing behind it can serve [a-z ]+; a load balancer only passes requests on\.$/);
    expect(step).toMatch(/^Add an app server and a .+ behind it\.$/);
    expect(screen.getByRole("list", { name: "Test case checks" }).closest("details")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/cloud bill|Monthly cost/);
  });

  it("says where to start when no arrow leaves the client", () => {
    expect(leadFor(["no route: nothing carries home_timeline requests from a client; draw an arrow from the client"])).toEqual({ why: "Nothing carries home timeline requests from a client.", step: "Draw an arrow from the client." });
    expect(leadFor(["unconnected: x has no arrows"])).toBeNull();
  });
});

describe("a design that passes (GH-72)", () => {
  const mine = monteCarlo(hybrid, tc, { runs: 3, maxRequests: 2000 });
  it("shows an estimated cloud bill in pounds with what it is, and the run count only inside the spread", () => {
    render(<RunResults mine={mine} refs={[]} testCaseLabel={tc.label} checks={tc.invariants} />);
    expect(screen.queryByRole("group", { name: "What to do next" })).toBeNull();
    const costLine = screen.getByText(/^Estimated cloud bill for this design:/);
    expect(costLine.textContent).toMatch(/Estimated cloud bill for this design: (£[\d,]+(\.\d\d)?|[\d.]+p) a month/);
    expect(costLine.textContent).toContain(COST_NOTE);
    expect(COST_NOTE).toContain("not what this site costs");
    const summary = screen.getByText("Show the spread");
    expect(summary.tagName).toBe("SUMMARY");
    expect(summary.closest("details")!.textContent).toContain("From 3 seeded runs.");
    expect(document.body.textContent).not.toMatch(/across \d+ runs/);
  });

  it("names the components the bill leaves out", () => {
    render(<RunResults mine={mine} refs={[]} testCaseLabel={tc.label} checks={tc.invariants} unpriced={["App servers", "Tweet store"]} />);
    expect(screen.getByText(unpricedLine(["App servers", "Tweet store"]))).toBeTruthy();
    expect(unpricedLine(["App servers"])).toBe("Not included: App servers uses the generic profile, which has no price. Pick a named profile in the inspector to include it.");
  });

  it("converts the simulator's dollars to pounds at the budget's rate", () => {
    expect(formatGbp(130.5)).toBe("£100.00"); // $1.305 to the pound
    expect(formatGbp(0.6525)).toBe("50p");
  });
});

describe("bringing the design back into view", () => {
  const box = { x: 100, y: 100, width: 50, height: 50 };
  const view = { scrollX: 0, scrollY: 0, zoom: 1, width: 800, height: 600 };
  it("sees a shape on screen, and none once the board is scrolled far away", () => {
    expect(anyInView([box], view)).toBe(true);
    expect(anyInView([box], { ...view, scrollX: -5000 })).toBe(false);
    expect(anyInView([{ x: 900, y: 100, width: -150, height: 50 }], view)).toBe(true); // drawn right to left
    const far = { x: 5000, y: 100, width: 50, height: 50 };
    expect(anyInView([far], view)).toBe(false);
    expect(anyInView([far], { ...view, zoom: 0.1 })).toBe(true); // zoomed out far enough to see it
  });
});
