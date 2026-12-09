import { describe, expect, it } from "vitest";
import type { SimEngine } from "@/src/contracts";
import { SIM_LIMITS } from "@/src/contracts";
import { graph, scenarioHidden, scenarioPublic } from "./__fixtures__/scenario";
import { codeGrade } from "./codeGrade";
import { simEngine } from "./simStub";
import type { AiSession } from "./sessions";

const session = (over: Partial<AiSession>): AiSession => ({
  id: "s", userId: "u", scenarioId: scenarioPublic.id, day: "2026-12-09", createdAt: new Date(), submittedAt: new Date(),
  graph, notesMd: "", estimates: {}, factsAsked: [], transcript: [], ...over,
});

describe("codeGrade", () => {
  it("passes estimates in band, fails missing ones and counts facts that matter", () => {
    const res = codeGrade(simEngine, scenarioPublic, scenarioHidden, session({ estimates: { peak_rps: 1_000 }, factsAsked: ["traffic", "colour"] }));
    expect(res.estimates).toEqual([{ id: "peak_rps", pass: true }, { id: "storage_gb", pass: false }]);
    expect(res.factsAsked).toBe(1); // colour does not matter
    expect(res.factsThatMatter).toBe(2);
  });

  it("runs every test case on the server budget and counts invariants", () => {
    const calls: unknown[] = [];
    const sim: SimEngine = {
      ...simEngine,
      simulate: (g, tc, opts) => {
        calls.push(opts);
        const r = simEngine.simulate(g, tc, opts);
        return { ...r, invariants: r.invariants.map((x, i) => ({ ...x, pass: i === 0 })) };
      },
    };
    const res = codeGrade(sim, scenarioPublic, scenarioHidden, session({}));
    expect(calls).toEqual([{ seed: 1, maxRequests: SIM_LIMITS.server.maxRequests }]);
    expect(res).toMatchObject({ invariantsPassed: 1, invariantsTotal: 2 });
  });
});
