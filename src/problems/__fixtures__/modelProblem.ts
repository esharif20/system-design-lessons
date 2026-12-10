// A small count-graded problem for unit tests: users with posts, an author shared by posts.
import { Problem } from "@/src/contracts";

const ref = { book: "ddia-1e", chapter: 2, page: 57, section: "Many-to-One and Many-to-Many Relationships" };
const domain = {
  entities: [
    { id: "user", label: "User", count: 1000 },
    { id: "post", label: "Post", count: 10000 },
  ],
  relationships: [{ id: "author", from: "post", to: "user", cardinality: "many_to_one", per: 1 }],
};
export const model = (storage: "reference" | "copied", kind: "relational" | "document" = "relational") => ({
  stores: [{ id: "s", kind }],
  entities: domain.entities.map((e) => ({ ...e, store: "s" })),
  relationships: domain.relationships.map((r) => ({ ...r, storage })),
});

export const modelProblem = Problem.parse({
  id: "tiny-model",
  title: "Tiny model",
  pattern: "P5",
  tier: "warmup",
  minutes: 5,
  format: "pick",
  grading: "model",
  briefMd: "Pick.",
  refs: [ref],
  palette: ["database"],
  domain,
  workload: [
    { id: "read-post", label: "Read a post", kind: "read", perSecond: 100, entity: "post", follow: ["author"] },
    { id: "rename-user", label: "Rename a user", kind: "update", perSecond: 1, entity: "user" },
  ],
  checks: [{ id: "cheap-rename", label: "A rename rewrites one record", op: "rename-user", metric: "copiesUpdated", max: 1 }],
  approaches: [
    { id: "refs", rank: 2, title: "Reference", model: model("reference"), matches: ["rel:author.reference"], tradeoffsMd: "One home.", expect: [{ testCase: "counts", pass: ["cheap-rename"] }], feedback: [{ type: "note", md: "Rename rewrites %{rename-user.copiesUpdated}." }] },
    { id: "refs-doc", rank: 1, title: "Reference in documents", model: model("reference", "document"), matches: ["rel:author.reference", "store:document"], tradeoffsMd: "Joins in code.", expect: [{ testCase: "counts", pass: ["cheap-rename"] }] },
  ],
  wrong: [
    { id: "copy", title: "Copy", model: model("copied"), matches: ["rel:author.copied"], unless: ["store:document"], whyMd: "Rewrites %{rename-user.copiesUpdated}.", claims: [{ kind: "fails", invariants: ["cheap-rename"] }, { kind: "count", op: "rename-user", metric: "copiesUpdated", min: 5 }] },
    { id: "copy-doc", title: "Copy in documents", model: model("copied", "document"), matches: ["rel:author.copied", "store:document"], whyMd: "Same.", claims: [{ kind: "fails", invariants: ["cheap-rename"] }] },
  ],
});
