// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadScenario } from "@/src/content";
import { ModelRun } from "./ModelRun";

afterEach(cleanup);

const scenario = loadScenario("ddia-1e.2.graph-or-not");
const model = scenario.referenceSolutions[0].model!;
const result = {
  requirements: [{ id: "a", check: "A profile card is one query.", pass: false, critique: "2 round trips." }],
  onSubmit: [{ id: "b", check: "Climbs to any depth." }],
};

describe("Run on a scenario graded by model", () => {
  it("shows the counts, the code-checked verdicts, what to do next and what waits for submit", async () => {
    const check = vi.fn().mockResolvedValue(result);
    render(<ModelRun scenario={scenario} model={model} warnings={[]} check={check} />);
    fireEvent.click(screen.getByRole("button", { name: "Run my design" }));
    expect(await screen.findByText("Fail")).toBeTruthy();
    expect(check).toHaveBeenCalledWith(scenario.id, model);
    expect(screen.getByRole("status").textContent).toContain("A profile card is one query.");
    expect(screen.getByText("Graded on submit")).toBeTruthy();
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getAllByRole("img").length).toBe(scenario.charts.length);
  });
  it("cannot run before there is a model", () => {
    render(<ModelRun scenario={scenario} model={null} warnings={["Member is not on the board."]} />);
    expect((screen.getByRole("button", { name: "Run my design" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Member is not on the board.")).toBeTruthy();
  });
});
