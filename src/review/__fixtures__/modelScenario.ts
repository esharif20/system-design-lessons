// Tests only: a small data-model scenario (ADR 0009) with example sizes of ours.
import { ScenarioHidden, ScenarioPublic } from "@/src/contracts";

// Users with positions at organisations (example sizes, ours): 3,000 positions over 200 organisations.
export const domain = {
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
export const modelOf = (works_at: "reference" | "copied") => ({
  stores: [{ id: "db", kind: "document" }],
  entities: domain.entities.map((e) => ({ ...e, store: "db" })),
  relationships: domain.relationships.map((r) => ({ ...r, storage: r.id === "positions" ? "embedded" : works_at })),
});
// The reference designs hold one database, "db": the store their data models name.
const graph = { version: 1, nodes: [{ id: "db", type: "database", profile: "generic", params: {} }], edges: [] };
export const scenario = ScenarioPublic.parse({
  id: "demo.2.profile", book: "demo", chapter: 2, kind: "classic", title: "Profiles", timeLimitMin: 30, briefMd: "Store profiles.",
  palette: ["client", "app_server", "database"], estimates: [], testCases: [], concepts: [],
  grading: "model",
  domain,
  workload: [
    { id: "profile", label: "Show a profile", kind: "read", perSecond: 100, entity: "user", follow: ["positions", "works_at"] },
    { id: "rename-org", label: "Rename an organisation", kind: "update", perSecond: 0.01, entity: "org" },
  ],
  referenceSolutions: [{ id: "refs", rank: 1, title: "Refer by id", graph, whyMd: "References.", model: modelOf("reference") }],
});
export const hidden = ScenarioHidden.parse({
  id: "demo.2.profile", facts: [], estimateBands: [], rubric: [{ id: "locality", check: "Explains locality", guide: "Says the profile is read whole." }],
  requirements: [
    { id: "one-trip", check: "A profile is one round trip", guide: "", code: { op: "profile", metric: "roundTrips", max: 1 } },
    { id: "company-page", check: "Organisations can have their own page", guide: "Organisations are entities." },
    { id: "cheap-rename", check: "A rename rewrites one record", guide: "", code: { op: "rename-org", metric: "copiesUpdated", max: 1 } },
  ],
});
