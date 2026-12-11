// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadScenario } from "@/src/content";
import { buildDoc } from "./doc";
import { DesignDoc } from "./DesignDoc";

vi.mock("server-only", () => ({}));
const { loadHidden } = await import("@/src/content/hidden");
afterEach(cleanup);

describe("the design doc", () => {
  it("shows the story, every fact, the scale and the checks before any run", () => {
    const id = "slice.video-streaming.play-position.staff";
    const doc = buildDoc(loadScenario(id), loadHidden(id));
    render(<DesignDoc doc={doc} />);
    const facts = screen.getByRole("region", { name: "Facts" });
    for (const f of doc.facts) expect(facts.textContent).toContain(f.text);
    expect(screen.getByRole("region", { name: "The run" }).textContent).toMatch(/1\/200/);
    const checks = screen.getByRole("region", { name: "Checks" });
    expect(within(checks).getAllByText(/Costs under £/)).toHaveLength(doc.cases.length);
    expect(within(checks).getAllByText("Resume: p99 under 200 ms").length).toBe(doc.cases.length);
  });
});
