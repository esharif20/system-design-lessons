import { describe, expect, it } from "vitest";
import { DataModel, WorkloadOp, type DataModelKind } from "@/src/contracts/scenario";
import { countCosts, countSeries, perSecond } from "./counts";

// The résumé, with example sizes: 1,000 users with 3 positions and 2 schools each, 50 regions and
// 200 organisations. Every expected figure below is worked by hand in the comment beside it.
type Choice = { kind: Record<string, DataModelKind>; store: Record<string, string>; storage: Record<string, "embedded" | "reference" | "copied"> };
function resume(c: Choice) {
  return DataModel.parse({
    stores: Object.entries(c.kind).map(([id, kind]) => ({ id, kind })),
    entities: [
      { id: "user", label: "User", store: c.store.user, count: 1000 },
      { id: "position", label: "Position", store: c.store.position, count: 3000 },
      { id: "education", label: "Education", store: c.store.education, count: 2000 },
      { id: "region", label: "Region", store: c.store.region, count: 50 },
      { id: "org", label: "Organisation", store: c.store.org, count: 200 },
    ],
    relationships: [
      { id: "positions", from: "user", to: "position", cardinality: "one_to_many", per: 3, storage: c.storage.positions },
      { id: "schools", from: "user", to: "education", cardinality: "one_to_many", per: 2, storage: c.storage.schools },
      { id: "lives_in", from: "user", to: "region", cardinality: "many_to_one", per: 1, storage: c.storage.lives_in },
      { id: "works_at", from: "position", to: "org", cardinality: "many_to_one", per: 1, storage: c.storage.works_at },
    ],
  });
}
const all = (store: string) => ({ user: store, position: store, education: store, region: store, org: store });
const relational = resume({ kind: { pg: "relational" }, store: all("pg"), storage: { positions: "reference", schools: "reference", lives_in: "reference", works_at: "reference" } });
const denormalised = resume({ kind: { mongo: "document" }, store: all("mongo"), storage: { positions: "embedded", schools: "embedded", lives_in: "copied", works_at: "copied" } });
const docRefs = resume({ kind: { mongo: "document" }, store: all("mongo"), storage: { positions: "embedded", schools: "embedded", lives_in: "reference", works_at: "reference" } });

const op = (o: unknown) => WorkloadOp.parse(o);
const profile = op({ id: "profile", label: "Show a profile", kind: "read", perSecond: 500, entity: "user", follow: ["positions", "schools", "lives_in", "works_at"] });
const renameOrg = op({ id: "rename-org", label: "Rename an organisation", kind: "update", perSecond: 0.01, entity: "org" });
const renameRegion = op({ id: "rename-region", label: "Rename a region", kind: "update", perSecond: 0.001, entity: "region" });
const employees = op({ id: "employees", label: "List an organisation's people", kind: "read", perSecond: 5, entity: "org", follow: ["works_at", "positions"] });
const one = (m: DataModel, o: WorkloadOp) => countCosts(m, [o])[0];

describe("countCosts: reading a profile", () => {
  it("relational, all references: one query, every record a lookup, joins two deep", () => {
    // 1 user + 3 positions + 2 schools + 1 region + 3 organisations = 10; user->position->org is 2 joins.
    expect(one(relational, profile)).toMatchObject({ lookups: 10, roundTrips: 1, joinDepth: 2, hops: 0, copiesUpdated: 0 });
  });

  it("document with embedded lists and copied names: one record, one trip", () => {
    expect(one(denormalised, profile)).toMatchObject({ lookups: 1, roundTrips: 1, joinDepth: 0 });
  });

  it("document with references: the application joins with a follow-up query per reference", () => {
    // 1 user (positions and schools inside) + 1 region + 3 organisations = 5 lookups; 1 + 2 follow-ups.
    expect(one(docRefs, profile)).toMatchObject({ lookups: 5, roundTrips: 3, joinDepth: 0 });
  });

  it("a reference across two stores is an application join even when both are relational", () => {
    const split = resume({ kind: { pg: "relational", geo: "relational" }, store: { ...all("pg"), region: "geo" }, storage: { positions: "reference", schools: "reference", lives_in: "reference", works_at: "reference" } });
    expect(one(split, profile)).toMatchObject({ lookups: 10, roundTrips: 2, joinDepth: 2 });
  });
});

describe("countCosts: updates", () => {
  it("normalised: a rename rewrites one record", () => {
    expect(one(relational, renameOrg)).toMatchObject({ copiesUpdated: 1, lookups: 1, roundTrips: 1 });
    expect(one(docRefs, renameRegion)).toMatchObject({ copiesUpdated: 1 });
  });

  it("copied: a rename also rewrites every copy", () => {
    // 3,000 positions over 200 organisations = 15 copies, plus the organisation itself.
    expect(one(denormalised, renameOrg)).toMatchObject({ copiesUpdated: 16, lookups: 16, roundTrips: 1 });
    // 1,000 users over 50 regions = 20 copies, plus the region.
    expect(one(denormalised, renameRegion)).toMatchObject({ copiesUpdated: 21 });
  });

  it("an embedded one-to-many child is rewritten with its one parent; a shared embedded value is copied", () => {
    const pos = op({ id: "edit-position", label: "Edit a position", kind: "update", perSecond: 1, entity: "position" });
    expect(one(denormalised, pos)).toMatchObject({ copiesUpdated: 1 }); // the user document holding it
    const sharedRegion = resume({ kind: { mongo: "document" }, store: all("mongo"), storage: { positions: "embedded", schools: "embedded", lives_in: "embedded", works_at: "reference" } });
    expect(one(sharedRegion, renameRegion)).toMatchObject({ copiesUpdated: 21 }); // many-to-one embedded = 20 copies + the region
  });

  it("copies in another store cost a round trip there", () => {
    const split = resume({ kind: { mongo: "document", pg: "relational" }, store: { ...all("mongo"), org: "pg" }, storage: { positions: "embedded", schools: "embedded", lives_in: "reference", works_at: "copied" } });
    expect(one(split, renameOrg)).toMatchObject({ copiesUpdated: 16, roundTrips: 2 });
  });
});

describe("countCosts: walking a relationship backwards", () => {
  it("relational: two joins find the people", () => {
    // 1 org + 15 positions (3,000 / 200) + 15 users (one each) = 31 lookups.
    expect(one(relational, employees)).toMatchObject({ lookups: 31, roundTrips: 1, joinDepth: 2 });
  });

  it("document with copies: one query inside the user documents finds them", () => {
    // 1 org, then one query over users matching the copied name: 15 more; the users are those documents.
    expect(one(denormalised, employees)).toMatchObject({ lookups: 16, roundTrips: 2 });
  });
});

describe("countCosts: reaching embedded records by reference", () => {
  it("a join into positions kept inside member rows reads those rows, so the step back to members is free", () => {
    // Relational with JSON columns: positions embedded in users, organisations referenced.
    const hybrid = resume({ kind: { pg: "relational" }, store: all("pg"), storage: { positions: "embedded", schools: "embedded", lives_in: "reference", works_at: "reference" } });
    // 1 org + 15 positions found by the join (inside 15 user rows); the users are those rows.
    expect(one(hybrid, employees)).toMatchObject({ lookups: 16, roundTrips: 1, joinDepth: 1 });
  });
});

describe("countCosts: traversals", () => {
  const places = (kind: DataModelKind, storage: "reference" | "embedded") =>
    DataModel.parse({
      stores: [{ id: "s", kind }],
      entities: [{ id: "place", label: "Place", store: "s", count: 10_000 }],
      relationships: [{ id: "within", from: "place", to: "place", cardinality: "many_to_many", per: 2, storage }],
    });
  const walk = op({ id: "walk", label: "Places within a place", kind: "traverse", perSecond: 1, entity: "place", via: "within", depth: 3, maxDepth: 6 });

  it("counts records level by level: 1 + 2 + 4 + 8 = 15", () => {
    expect(one(places("graph", "reference"), walk)).toMatchObject({ lookups: 15, roundTrips: 1, hops: 3, joinDepth: 0 });
    expect(one(places("relational", "reference"), walk)).toMatchObject({ lookups: 15, roundTrips: 1, joinDepth: 3 });
    expect(one(places("document", "reference"), walk)).toMatchObject({ lookups: 15, roundTrips: 4, hops: 0 });
  });

  it("a nested tree is read in one record", () => {
    expect(one(places("document", "embedded"), walk)).toMatchObject({ lookups: 1, roundTrips: 1 });
  });

  it("charts a depth range", () => {
    const s = countSeries(places("document", "reference"), walk, { kind: "depth" }, [1, 2, 6]);
    expect(s.map((p) => [p.x, p.counts?.roundTrips, p.counts?.lookups])).toEqual([[1, 2, 3], [2, 3, 7], [6, 7, 127]]);
  });
});

describe("countCosts: gaps and charts", () => {
  it("reports an operation the model cannot answer, and still counts the rest", () => {
    const noOrg = DataModel.parse({ ...relational, relationships: relational.relationships.filter((r) => r.id !== "works_at") });
    const [p, r] = countCosts(noOrg, [profile, renameOrg]);
    expect(p).toMatchObject({ lookups: 0, error: "no relationship works_at" });
    expect(r).toMatchObject({ copiesUpdated: 1 });
    expect(one(relational, op({ id: "x", label: "x", kind: "read", perSecond: 1, entity: "user", follow: ["works_at"] })).error).toMatch(/not reached/);
  });

  it("charts what grows with one entity's size: copies grow with users, a normalised rename does not", () => {
    const xs = [1000, 10_000, 100_000];
    expect(countSeries(denormalised, renameRegion, { kind: "count", entity: "user" }, xs).map((p) => p.counts?.copiesUpdated)).toEqual([21, 201, 2001]);
    expect(countSeries(relational, renameRegion, { kind: "count", entity: "user" }, xs).map((p) => p.counts?.copiesUpdated)).toEqual([1, 1, 1]);
    expect(countSeries(relational, renameRegion, { kind: "depth" }, [1])[0].counts).toBeNull();
  });

  it("gives the load per second", () => {
    expect(perSecond(one(relational, profile), "lookups")).toBe(5000); // 10 lookups x 500 reads/s
  });
});

describe("DataModel", () => {
  it("rejects embedding across stores and unknown ids", () => {
    const bad = { stores: [{ id: "a", kind: "document" }, { id: "b", kind: "document" }], entities: [{ id: "u", label: "U", store: "a", count: 1 }, { id: "p", label: "P", store: "b", count: 1 }], relationships: [{ id: "r", from: "u", to: "p", cardinality: "one_to_many", per: 1, storage: "embedded" }] };
    expect(DataModel.safeParse(bad).success).toBe(false);
    expect(DataModel.safeParse({ ...bad, entities: [{ id: "u", label: "U", store: "zzz", count: 1 }], relationships: [] }).success).toBe(false);
  });
});
