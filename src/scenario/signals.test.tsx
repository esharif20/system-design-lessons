// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { GradeResponse } from "@/src/contracts";
import { SignalsPanel } from "./SignalsPanel";
import { reviewSignals } from "./signals";

afterEach(cleanup);
const grade = (over: Partial<GradeResponse["code"]> = {}, rubric: GradeResponse["rubric"] = []): GradeResponse => ({
  code: { estimates: [{ id: "a", pass: true }, { id: "b", pass: false }], invariantsPassed: 5, invariantsTotal: 5, factsAsked: 4, factsThatMatter: 7, ...over },
  rubric,
  validated: false,
});
const by = (g: GradeResponse) => Object.fromEntries(reviewSignals(g).map((s) => [s.id, s]));

describe("review signals", () => {
  it("marks navigation and working design from the code grade, with the numbers as evidence", () => {
    const s = by(grade());
    expect(s.navigation).toMatchObject({ status: "met", evidence: ["Asked about 4 of 7 facts that matter.", "1 of 2 estimates in range."] });
    expect(s.working_design).toMatchObject({ status: "met", evidence: ["5 of 5 test-case checks pass in the simulator."] });
    expect(by(grade({ factsAsked: 1, invariantsPassed: 3 })).navigation.status).toBe("not_yet");
    expect(by(grade({ invariantsPassed: 3 })).working_design.status).toBe("not_yet");
  });

  it("uses a model's counted requirements for working design", () => {
    const model = { counts: [], gaps: [], requirements: [{ id: "r", check: "One trip", pass: false, by: "code" as const, critique: "Three trips." }, { id: "q", check: "x", pass: true, by: "ai" as const }] };
    expect(by(grade({ invariantsTotal: 0, model })).working_design).toMatchObject({ status: "not_yet", evidence: ["0 of 1 requirements met by the counts.", "Three trips."] });
  });

  it("marks the rubric signals from the labelled results, leading with what decided them", () => {
    const rubric: GradeResponse["rubric"] = [
      { id: "a", pass: true, critique: "Weighs fan-out on read against write.", signal: "compares_options" },
      { id: "b", pass: false, critique: "No failure case.", signal: "failure_thinking" },
      { id: "c", pass: false, critique: "Mean, not p99.", signal: "ties_to_requirements" },
      { id: "d", pass: true, critique: "Sized with numbers.", signal: "ties_to_requirements" },
    ];
    const s = by(grade({}, rubric));
    expect(s.compares_options).toMatchObject({ status: "met", evidence: ["1 of 1 checks pass.", "Weighs fan-out on read against write."] });
    expect(s.failure_thinking).toMatchObject({ status: "not_yet", evidence: ["0 of 1 checks pass.", "No failure case."] });
    expect(s.ties_to_requirements.status).toBe("met");
    expect(by(grade()).compares_options.status).toBe("unchecked");
  });

  it("shows five signals with a status each and no verdict", () => {
    render(<SignalsPanel grade={grade()} />);
    expect(screen.getAllByRole("listitem").filter((l) => l.dataset.status)).toHaveLength(5);
    expect(document.body.textContent).not.toMatch(/\b(hire|no hire|strong hire)\b/i);
  });
});
