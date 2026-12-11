import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Home from "@/app/page";
import { loadProblems } from "@/src/problems/load";
import { homeCounts } from "./counts";
import { fmtMs } from "./heroModel";
import { RPS_RANGE, liveStats } from "./miniSim";
import { STEPS } from "./steps";

// What a visitor with JS off gets: everything but the hero animation is in the HTML.
describe("homepage markup", () => {
  const html = renderToStaticMarkup(<Home />);
  it("has the headline, both buttons and the proof line from live counts", () => {
    expect(html).toContain("Design the system. Then run it");
    expect(html).toContain("Start chapter 1");
    expect(html).toContain(`aria-label="1 book · ${homeCounts().scenarios} live scenarios · ${loadProblems().length} practice problems · free"`);
  });
  it("renders the h1 visible on the server", () => {
    expect(html).toMatch(/<h1 class="home-h1">Design the system\. Then run it\.<\/h1>/);
    expect(html).not.toContain("visibility:hidden");
  });
  it("shows the shelf with DDIA free and AI Engineering coming", () => {
    expect(html).toContain("Designing Data-Intensive Applications");
    expect(html).toContain(">Free<");
    expect(html).toContain("AI Engineering");
    expect(html).toContain(">Coming<");
    expect(html).toContain("Load parameters, tail latency");
  });
  it("says in words that the cover opens the book", () => {
    expect(html).toContain(">Open the book <");
  });
  it("lists all eight steps", () => {
    for (const s of STEPS) expect(html).toContain(`>${s.title}<`);
  });
  it("renders the hero p99 chip server side, from analyse()", () => {
    expect(html).toContain(`p99 <b>${fmtMs(liveStats(RPS_RANGE.start).p99Ms)}</b>`);
  });
});
