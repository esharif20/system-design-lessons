import { describe, expect, it } from "vitest";
import { buildPrompt } from "./grader";
import { AI_REQUIREMENT, aiRequirementItems, mergeAiRequirements, modelCodeGrade } from "./modelGrade";
import { hidden, modelOf, scenario } from "./__fixtures__/modelScenario";

describe("modelCodeGrade", () => {
  it("counts the model and marks the requirements code can check", () => {
    const g = modelCodeGrade(scenario, hidden, modelOf("copied"));
    expect(g.counts.map((c) => [c.op, c.roundTrips, c.copiesUpdated])).toEqual([["profile", 1, 0], ["rename-org", 1, 16]]);
    expect(g.gaps).toEqual([]);
    expect(g.requirements.map((r) => [r.id, r.pass, r.by])).toEqual([["one-trip", true, "code"], ["cheap-rename", false, "code"]]);
    expect(g.requirements[1].critique).toBe("Rename an organisation: 16 records rewritten; at most 1 passes. Counts use our example sizes.");
  });

  it("references trade a round trip for a single rewrite", () => {
    const g = modelCodeGrade(scenario, hidden, modelOf("reference"));
    expect(g.requirements.map((r) => r.pass)).toEqual([false, true]); // 2 round trips; 1 record rewritten
  });

  it("fails every code check, with a reason, when no model or a broken one was submitted", () => {
    for (const [sub, why] of [[null, "no data model was submitted"], [{ stores: [] }, "the data model is not valid"]] as const) {
      const g = modelCodeGrade(scenario, hidden, sub);
      expect(g.counts.every((c) => c.error?.startsWith(why))).toBe(true);
      expect(g.gaps[0]).toMatch(why);
      expect(g.requirements.every((r) => !r.pass && r.critique?.includes(why))).toBe(true);
    }
  });

  it("lists where the model departs from the domain", () => {
    const m = modelOf("copied");
    const g = modelCodeGrade(scenario, hidden, { ...m, relationships: m.relationships.filter((r) => r.id !== "works_at") });
    expect(g.gaps).toEqual(["relationship works_at has no storage"]);
    expect(g.counts[0].error).toBe("no relationship works_at");
  });
});

describe("AI-marked requirements", () => {
  it("go to the grader under a prefix and come back in the scenario's order", () => {
    expect(aiRequirementItems(hidden).map((r) => r.id)).toEqual([`${AI_REQUIREMENT}company-page`]);
    const code = modelCodeGrade(scenario, hidden, modelOf("reference"));
    const results = [
      { id: "locality", pass: true, critique: "Reads whole." },
      { id: `${AI_REQUIREMENT}company-page`, pass: true, critique: "Organisations are entities." },
    ];
    const merged = mergeAiRequirements(hidden, code, results);
    expect(merged.rubric.map((r) => r.id)).toEqual(["locality"]);
    expect(merged.model.requirements.map((r) => [r.id, r.by, r.pass])).toEqual([["one-trip", "code", false], ["company-page", "ai", true], ["cheap-rename", "code", true]]);
  });
});

describe("grader prompt", () => {
  const input = { userId: "u", owner: false, rubric: [], notesMd: "n", graph: { version: 1 as const, nodes: [], edges: [] }, transcript: [] };
  it("shows the data model only when there is one, so chapter 1 prompts are unchanged", () => {
    expect(buildPrompt(input, [])).not.toContain("data_model");
    expect(buildPrompt({ ...input, dataModel: modelOf("copied") as never }, [])).toContain('<data_model>\n{"stores"');
  });
});

