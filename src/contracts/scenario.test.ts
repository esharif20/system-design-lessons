import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { domainGaps, ScenarioHidden, ScenarioPublic } from "./scenario";

const CH1 = path.join(process.cwd(), "content/ddia-1e/ch01/scenarios");
const json = (...p: string[]) => JSON.parse(readFileSync(path.join(...p), "utf8"));

// A small model scenario: users with positions at organisations (example sizes, ours).
const domain = {
  entities: [
    { id: "user", label: "User", count: 1000 },
    { id: "position", label: "Position", count: 3000 },
    { id: "org", label: "Organisation", count: 200 },
  ],
  relationships: [
    { id: "positions", from: "user", to: "position", cardinality: "one_to_many", per: 3 },
    { id: "works_at", from: "position", to: "org", cardinality: "many_to_one", per: 1 },
  ],
};
const model = (storage: "reference" | "copied") => ({
  stores: [{ id: "db", kind: "document" }],
  entities: domain.entities.map((e) => ({ ...e, store: "db" })),
  relationships: domain.relationships.map((r) => ({ ...r, storage: r.id === "positions" ? "embedded" : storage })),
});
const base = {
  id: "demo.2.profile",
  book: "demo",
  chapter: 2,
  kind: "classic",
  title: "Profiles",
  timeLimitMin: 30,
  briefMd: "Store profiles.",
  palette: ["client", "app_server", "database"],
  estimates: [],
  testCases: [],
  concepts: [],
};
// The reference designs hold one database, "db": the store their data models name.
const graph = { version: 1, nodes: [{ id: "db", type: "database", profile: "generic", params: {} }], edges: [] };
const modelScenario = {
  ...base,
  grading: "model",
  domain,
  workload: [
    { id: "profile", label: "Show a profile", kind: "read", perSecond: 100, entity: "user", follow: ["positions", "works_at"] },
    { id: "rename-org", label: "Rename an organisation", kind: "update", perSecond: 0.01, entity: "org" },
  ],
  referenceSolutions: [
    { id: "copies", rank: 1, title: "Copy names", graph, whyMd: "Copies.", model: model("copied") },
    { id: "refs", rank: 2, title: "Refer by id", graph, whyMd: "References.", model: model("reference") },
  ],
};

describe("scenario grading", () => {
  it("leaves chapter 1 scenarios as simulator scenarios", () => {
    for (const dir of readdirSync(CH1)) {
      const s = ScenarioPublic.parse(json(CH1, dir, "scenario.json"));
      expect(s.grading, dir).toBe("sim");
      expect(s.testCases.length, dir).toBeGreaterThan(0);
      expect(ScenarioHidden.parse(json(CH1, dir, "hidden.json")).requirements, dir).toEqual([]);
    }
  });

  it("still needs a test case when the simulator grades", () => {
    expect(ScenarioPublic.safeParse({ ...base, referenceSolutions: [{ id: "a", rank: 1, title: "A", graph, whyMd: "x" }] }).success).toBe(false);
  });

  it("accepts a model scenario with a domain, a workload and a model per reference", () => {
    const s = ScenarioPublic.parse(modelScenario);
    expect(s.grading).toBe("model");
    expect(s.workload?.map((o) => o.kind)).toEqual(["read", "update"]);
  });

  it("rejects a model scenario missing its domain, its workload or a reference's model", () => {
    const issues = (x: unknown) => ScenarioPublic.safeParse(x).error?.issues.map((i) => i.message) ?? [];
    expect(issues({ ...modelScenario, domain: undefined })).toContain("a model scenario needs a domain");
    expect(issues({ ...modelScenario, workload: undefined })).toContain("a model scenario needs a workload");
    const noModel = { ...modelScenario, referenceSolutions: [{ ...modelScenario.referenceSolutions[0], model: undefined }] };
    expect(issues(noModel)).toContain("copies needs a data model");
  });

  it("rejects a reference whose stores are not databases in its design", () => {
    const empty = { ...modelScenario, referenceSolutions: [{ ...modelScenario.referenceSolutions[0], graph: { version: 1, nodes: [], edges: [] } }] };
    expect(ScenarioPublic.safeParse(empty).error?.issues.map((i) => i.message)).toContain("copies: store db is not a database in its design");
  });

  it("rejects a workload naming ids outside the domain", () => {
    const bad = { ...modelScenario, workload: [{ id: "x", label: "x", kind: "read", perSecond: 1, entity: "user", follow: ["schools"] }] };
    expect(ScenarioPublic.safeParse(bad).error?.issues.map((i) => i.message)).toContain("x names schools, not in the domain");
  });

  it("finds where a model departs from the domain", () => {
    const m = model("reference");
    const changed = { ...m, entities: m.entities.filter((e) => e.id !== "org").concat({ id: "tag", label: "Tag", store: "db", count: 1 }), relationships: m.relationships.map((r) => (r.id === "positions" ? { ...r, per: 5 } : r)) };
    expect(domainGaps(changed as never, domain as never)).toEqual(["entity org is not placed in a store", "relationship positions differs from the domain", "tag is not in the domain"]);
    expect(domainGaps(model("copied") as never, domain as never)).toEqual([]);
  });

  it("takes requirements that code marks from the counts, and ones the AI grader marks", () => {
    const h = ScenarioHidden.parse({
      id: "demo.2.profile",
      facts: [],
      estimateBands: [],
      rubric: [],
      requirements: [
        { id: "cheap-rename", check: "A rename rewrites one record", guide: "Organisation names are kept once.", code: { op: "rename-org", metric: "copiesUpdated", max: 1 } },
        { id: "company-page", check: "Organisations can have their own page", guide: "Organisations are entities, not strings." },
      ],
    });
    expect(h.requirements.map((r) => Boolean(r.code))).toEqual([true, false]);
  });
});
