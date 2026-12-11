// GH-87: Review's per-signal feedback. Each signal is met or not yet, with the evidence that decided
// it, from the code grade and the rubric results the grader labelled. Never a hire verdict.
import type { GradeResponse, ReviewSignal } from "@/src/contracts";

export type SignalStatus = "met" | "not_yet" | "unchecked";
export type SignalResult = { id: ReviewSignal; label: string; status: SignalStatus; evidence: string[] };

export const SIGNAL_LABEL: Record<ReviewSignal, string> = {
  navigation: "Works through the problem in order",
  working_design: "Reaches a working design",
  compares_options: "Compares options",
  ties_to_requirements: "Ties choices to the requirements",
  failure_thinking: "Thinks about failure and growth",
};

const half = (n: number, of: number) => of > 0 && n * 2 >= of;

export function reviewSignals(grade: GradeResponse): SignalResult[] {
  const c = grade.code;
  const est = c.estimates.filter((e) => e.pass).length;
  const navigation: SignalResult = {
    id: "navigation",
    label: SIGNAL_LABEL.navigation,
    status: half(c.factsAsked, c.factsThatMatter) && (c.estimates.length === 0 || half(est, c.estimates.length)) ? "met" : "not_yet",
    evidence: [
      `Asked about ${c.factsAsked} of ${c.factsThatMatter} facts that matter.`,
      ...(c.estimates.length ? [`${est} of ${c.estimates.length} estimates in range.`] : []),
    ],
  };

  let working: SignalResult = { id: "working_design", label: SIGNAL_LABEL.working_design, status: "unchecked", evidence: ["No test cases or counted requirements for this scenario."] };
  const coded = c.model?.requirements.filter((r) => r.by === "code") ?? [];
  if (coded.length) {
    const ok = coded.filter((r) => r.pass).length;
    working = { ...working, status: ok === coded.length ? "met" : "not_yet", evidence: [`${ok} of ${coded.length} requirements met by the counts.`, ...coded.filter((r) => !r.pass).slice(0, 1).map((r) => r.critique ?? r.check)] };
  } else if (c.invariantsTotal > 0) {
    working = { ...working, status: c.invariantsPassed === c.invariantsTotal ? "met" : "not_yet", evidence: [`${c.invariantsPassed} of ${c.invariantsTotal} test-case checks pass in the simulator.`] };
  }

  const fromRubric = (id: Exclude<ReviewSignal, "navigation" | "working_design">): SignalResult => {
    const items = grade.rubric.filter((r) => r.signal === id);
    if (!items.length) return { id, label: SIGNAL_LABEL[id], status: "unchecked", evidence: ["Not checked in this scenario."] };
    const passed = items.filter((r) => r.pass);
    const met = passed.length > 0 && half(passed.length, items.length);
    // Evidence leads with what decided it: a pass when met, the first gap when not.
    const lead = met ? passed : items.filter((r) => !r.pass);
    return { id, label: SIGNAL_LABEL[id], status: met ? "met" : "not_yet", evidence: [`${passed.length} of ${items.length} checks pass.`, ...lead.slice(0, 2).map((r) => r.critique)] };
  };

  return [navigation, working, fromRubric("compares_options"), fromRubric("ties_to_requirements"), fromRubric("failure_thinking")];
}
