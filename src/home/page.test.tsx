import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Home from "@/app/page";
import { STEPS } from "./steps";

// What a visitor with JS off gets: everything but the hero animation is in the HTML.
describe("homepage markup", () => {
  const html = renderToStaticMarkup(<Home />);
  it("has the headline, both buttons and the proof line from live counts", () => {
    expect(html).toContain("Design the system. Then run it");
    expect(html).toContain("Start chapter 1");
    expect(html).toContain("Browse books");
    expect(html).toMatch(/1 book · 2 live scenarios/);
  });
  it("shows the shelf with DDIA free and AI Engineering coming", () => {
    expect(html).toContain("Designing Data-Intensive Applications");
    expect(html).toContain(">Free<");
    expect(html).toContain("AI Engineering");
    expect(html).toContain(">Coming<");
  });
  it("lists all eight steps", () => {
    for (const s of STEPS) expect(html).toContain(`>${s.title}<`);
  });
  it("renders the hero p99 server side", () => {
    expect(html).toMatch(/p99 <span[^>]*>\d+ ms/);
  });
});
