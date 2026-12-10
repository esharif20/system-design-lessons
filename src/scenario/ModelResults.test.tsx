// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DataModel, ScenarioPublic, type GradeResponse } from "@/src/contracts";
import { modelCodeGrade } from "@/src/review/modelGrade";
import { hidden, modelOf, scenario as base } from "@/src/review/__fixtures__/modelScenario";
import { EndScreen } from "./EndScreen";
import { ModelResults, OURS_NOTE } from "./ModelResults";

afterEach(cleanup);
const scenario = ScenarioPublic.parse({ ...base, charts: [{ op: "rename-org", metric: "copiesUpdated", axis: { kind: "count", entity: "position" }, xs: [3000, 30_000, 300_000] }] });
const mine = DataModel.parse(modelOf("copied"));
const graded = modelCodeGrade(scenario, hidden, mine);
const withAi = { ...graded, requirements: [...graded.requirements, { id: "company-page", check: "Organisations can have their own page", pass: true, by: "ai" as const, critique: "Organisations are entities." }] };

describe("ModelResults", () => {
  it("leads with a verdict and lists failures first, saying who marked each", () => {
    render(<ModelResults model={withAi} scenario={scenario} mine={mine} />);
    expect(screen.getByText(/Not yet: 1 of 3 requirements/)).toBeTruthy();
    const rows = within(screen.getByLabelText("Requirement checks")).getAllByRole("listitem");
    expect(rows[0].textContent).toContain("A rename rewrites one record");
    expect(rows[0].textContent).toContain("by code");
    expect(rows.at(-1)!.textContent).toContain("by AI, unvalidated");
  });

  it("puts your counts beside each reference's, labels them ours, and hides empty metrics", () => {
    const { container } = render(<ModelResults model={withAi} scenario={scenario} mine={mine} />);
    expect(screen.getByText(OURS_NOTE)).toBeTruthy();
    const table = screen.getByRole("table");
    expect(within(table).getAllByText("Yours")).toHaveLength(2);
    expect(within(table).getAllByText("Refer by id")).toHaveLength(2);
    expect(within(table).getAllByText("16")).toHaveLength(2); // your rename looks up and rewrites 16 records
    expect(within(table).queryByText("Graph hops")).toBeNull();
    expect(container.textContent).toContain("Show a profile");
  });

  it("charts the scenario's range: your copies grow with positions, the reference's stay at one", () => {
    render(<ModelResults model={withAi} scenario={scenario} mine={mine} />);
    const chart = screen.getByRole("img");
    expect(chart.getAttribute("aria-label")).toBe("Rename an organisation: records rewritten: Yours 16, 151, 1,501; Refer by id 1, 1, 1");
  });

  it("shows only your counts and requirements without the scenario, and says what the model cannot answer", () => {
    const empty = modelCodeGrade(scenario, hidden, null);
    render(<ModelResults model={empty} />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getAllByText(/Cannot answer: no data model was submitted/)).toHaveLength(2);
    expect(screen.getByLabelText("Where your model departs from the scenario").textContent).toContain("no data model was submitted");
  });
});

describe("EndScreen for a data-model scenario", () => {
  it("scores code-checked requirements in place of test cases", () => {
    const grade: GradeResponse = { code: { estimates: [], invariantsPassed: 0, invariantsTotal: 0, factsAsked: 1, factsThatMatter: 1, model: withAi }, rubric: [], validated: false };
    const { container } = render(<EndScreen grade={grade} nodeLabel={(id) => id} scenario={scenario} dataModel={mine} />);
    expect(container.textContent).toContain("Requirements met, checked by code1/2");
    expect(container.textContent).not.toContain("Test cases passed");
    expect(screen.getByRole("table")).toBeTruthy();
  });
});
