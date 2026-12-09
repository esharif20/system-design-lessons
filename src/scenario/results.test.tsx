// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { loadScenario } from "@/src/content";
import type { GradeResponse } from "@/src/contracts";
import { engine } from "@/src/sim";
import { beatShare } from "./SplitView";
import { EndScreen } from "./EndScreen";
import { RevealCards } from "./RevealCards";
import { RunResults } from "./RunResults";
import { toView } from "./view";

afterEach(cleanup);
const scenario = loadScenario("ddia-1e.1.home-timeline");
const view = toView(scenario);
const tc = scenario.testCases[0];
const run = (g: (typeof scenario.referenceSolutions)[number]["graph"]) => engine.monteCarlo(g, tc, { runs: 6, maxRequests: 2000 });

describe("run results from fixture results", () => {
  const refs = scenario.referenceSolutions.map((r) => run(r.graph));
  const mine = run(scenario.referenceSolutions[0].graph);
  it("shows invariant chips, three histograms and one tick per reference, with no names", () => {
    const { container } = render(<RunResults mine={mine} refs={refs} testCaseLabel={tc.label} />);
    expect(screen.getAllByRole("figure").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByTestId("reference-tick").length).toBe(refs.length * screen.getAllByRole("figure").length);
    expect(screen.getByLabelText("Test case checks").children.length).toBe(mine.invariants.length);
    for (const r of scenario.referenceSolutions) expect(container.textContent).not.toContain(r.title);
  });
  it("shows cost in pounds", () => {
    render(<RunResults mine={mine} refs={[]} testCaseLabel={tc.label} />);
    expect(document.body.textContent).toMatch(/£|\dp/);
    expect(document.body.textContent).not.toContain("$");
  });
});

describe("the browser view before submit", () => {
  it("carries no reference names", () => {
    const json = JSON.stringify(view);
    for (const r of scenario.referenceSolutions) expect(json).not.toContain(r.title);
  });
});

describe("reveal and end screen", () => {
  it("lists references worst to best", () => {
    render(<RevealCards refs={[...scenario.referenceSolutions].reverse()} onOpen={() => {}} />);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(scenario.referenceSolutions.length);
    expect(items[0].textContent).toContain("1 of");
  });
  it("turns compareDesigns wins into the share a reference beats you", () => {
    const cmp = { results: {}, wins: [{ a: "mine", b: "ref", metric: "x.p99Ms", aBetterShare: 0.3 }] };
    expect(beatShare(cmp, "ref", "mine", "x.p99Ms")).toBeCloseTo(0.7);
    expect(beatShare(cmp, "ref", "mine", "other")).toBeNull();
  });
  const grade: GradeResponse = {
    code: { estimates: [{ id: "a", pass: true }], invariantsPassed: 1, invariantsTotal: 1, factsAsked: 1, factsThatMatter: 1, references: [{ id: "best", youBeatShare: 0.9 }] },
    rubric: [{ id: "r1", pass: false, critique: "Say why the cache is safe to lose.", component: "cache_1" }, { id: "r2", pass: true, critique: "Clear overall reasoning." }],
    validated: false,
  };
  it("shows stars, a gold star, written critiques and the unvalidated label", () => {
    render(<EndScreen grade={grade} bestReferenceId="best" nodeLabel={(id) => `Cache (${id})`} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toMatch(/3 of 3 stars.*gold/);
    expect(screen.getByText(/Unvalidated/)).toBeTruthy();
    expect(screen.getByText(/Say why the cache/)).toBeTruthy();
    expect(screen.getByText(/on Cache \(cache_1\)/)).toBeTruthy();
  });
});
