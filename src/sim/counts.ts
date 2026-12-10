// Cost counts for a data model under a workload (ADR 0009). Pure: no I/O, no randomness. Chapter 2
// has no latency figures, so we count work instead of timing it: records looked up, round trips to
// the stores, records rewritten by an update, and how deep joins or graph hops go. Every figure
// rests on example sizes of ours, so the page labels it so.
import type { CountMetric, Counts, DataModel, DataModelKind, OpCounts, WorkloadOp } from "@/src/contracts/scenario";

export type { Counts, OpCounts };


const zero = (): Counts => ({ lookups: 0, roundTrips: 0, copiesUpdated: 0, joinDepth: 0, hops: 0 });

type Rel = DataModel["relationships"][number];
type Ctx = { entity: Map<string, DataModel["entities"][number]>; kind: Map<string, DataModelKind>; rel: Map<string, Rel>; m: DataModel };

function ctxOf(m: DataModel): Ctx {
  const kind = new Map(m.stores.map((s) => [s.id, s.kind]));
  return { entity: new Map(m.entities.map((e) => [e.id, e])), kind, rel: new Map(m.relationships.map((r) => [r.id, r])), m };
}
const storeOf = (c: Ctx, entityId: string) => c.entity.get(entityId)!.store;
const kindOf = (c: Ctx, entityId: string) => c.kind.get(storeOf(c, entityId))!;

// Average `from` records pointing at one `to` record: the fan-in when a relationship is walked backwards.
const fanIn = (c: Ctx, r: Rel) => (r.per * c.entity.get(r.from)!.count) / c.entity.get(r.to)!.count;

class CountError extends Error {}

// The entity whose records physically hold this one's: up through one-to-many embeddings, so
// positions embedded in users are held in users records.
function container(c: Ctx, entityId: string): string {
  let at = entityId;
  for (let guard = 0; guard < c.m.entities.length; guard++) {
    const up = c.m.relationships.find((r) => r.to === at && r.from !== at && r.storage === "embedded" && r.cardinality === "one_to_many");
    if (!up) break;
    at = up.from;
  }
  return at;
}

// Read one root record, then each followed relationship in turn. A relationship is walked forwards
// from a reached `from` entity, else backwards from a reached `to` entity.
//   embedded or copied, forwards: the records are inside the ones already read: no extra work.
//   embedded or copied, backwards: a query inside the records holding `from` (its container):
//     one more round trip, unless this read already reached those records.
//   reference, same relational store: a join, one level deeper, in the same query.
//   reference, same graph store: one more hop, in the same query.
//   reference, document store or across stores: the application joins with a follow-up query.
// Every record reached counts as a lookup, so embedding shows up as locality.
function read(c: Ctx, root: string, follow: string[]): Counts {
  const out = zero();
  out.lookups = 1;
  out.roundTrips = 1;
  const reached = new Map<string, { items: number; depth: number }>([[root, { items: 1, depth: 0 }]]);
  const queried = new Set([container(c, root)]);
  for (const id of follow) {
    const r = c.rel.get(id);
    if (!r) throw new CountError(`no relationship ${id}`);
    const forwards = reached.has(r.from);
    if (!forwards && !reached.has(r.to)) throw new CountError(`${id} starts from an entity this read has not reached`);
    const a = forwards ? r.from : r.to;
    const b = forwards ? r.to : r.from;
    const at = reached.get(a)!;
    const items = at.items * (forwards ? r.per : fanIn(c, r));
    let depth = at.depth;
    if (r.storage !== "reference") {
      if (!forwards && !queried.has(container(c, b))) {
        out.roundTrips += 1;
        out.lookups += items;
        queried.add(container(c, b));
      }
    } else {
      out.lookups += items;
      const same = storeOf(c, a) === storeOf(c, b);
      const kind = kindOf(c, a);
      depth += 1;
      if (same && kind === "relational") out.joinDepth = Math.max(out.joinDepth, depth);
      else if (same && kind === "graph") out.hops = Math.max(out.hops, depth);
      else out.roundTrips += 1;
      // Reaching records by reference reads the records that hold them: joining into positions kept
      // inside member rows reads those member rows, so stepping back to the members is free.
      queried.add(container(c, b));
    }
    const prev = reached.get(b);
    reached.set(b, { items: (prev?.items ?? 0) + items, depth: Math.max(prev?.depth ?? 0, depth) });
  }
  return out;
}

// Change one record's human-meaningful fields wherever they are kept. The record itself is
// rewritten if it stands alone (nothing embeds it one-to-many). Each relationship that copies it,
// or embeds it while it is shared (many-to-one, many-to-many: duplication by another name), adds
// every holder; one that embeds it one-to-many adds its one parent. Round trips: one per store
// touched, since an UPDATE or updateMany reaches every matching record in one statement.
function update(c: Ctx, entityId: string): Counts {
  const out = zero();
  const stores = new Set<string>();
  const into = c.m.relationships.filter((r) => r.to === entityId && r.from !== entityId && r.storage !== "reference");
  if (!into.some((r) => r.storage === "embedded" && r.cardinality === "one_to_many")) {
    out.copiesUpdated += 1;
    stores.add(storeOf(c, entityId));
  }
  for (const r of into) {
    out.copiesUpdated += r.storage === "embedded" && r.cardinality === "one_to_many" ? 1 : fanIn(c, r);
    stores.add(storeOf(c, r.from));
  }
  out.lookups = out.copiesUpdated;
  out.roundTrips = stores.size;
  return out;
}

// Follow a self-relationship (location within location, person knows person) `depth` levels from
// one record; level k reaches per^k records. By reference, a graph store walks it in one query of
// `depth` hops and a relational store in one recursive query `depth` joins deep; a document store
// needs a follow-up query per level. Embedded or copied, the levels are inside the first record.
function traverse(c: Ctx, entityId: string, via: string, depth: number): Counts {
  const r = c.rel.get(via);
  if (!r) throw new CountError(`no relationship ${via}`);
  if (r.from !== entityId || r.to !== entityId) throw new CountError(`${via} does not link ${entityId} to itself`);
  const out = zero();
  out.roundTrips = 1;
  if (r.storage !== "reference") {
    out.lookups = 1;
    return out;
  }
  let level = 1;
  out.lookups = 1;
  for (let k = 1; k <= depth; k++) out.lookups += (level *= r.per);
  const kind = kindOf(c, entityId);
  if (kind === "graph") out.hops = depth;
  else if (kind === "relational") out.joinDepth = depth;
  else out.roundTrips += depth;
  return out;
}

function countOne(c: Ctx, op: WorkloadOp, depth?: number): Counts {
  if (!c.entity.has(op.entity)) throw new CountError(`no entity ${op.entity}`);
  if (op.kind === "read") return read(c, op.entity, op.follow);
  if (op.kind === "update") return update(c, op.entity);
  return traverse(c, op.entity, op.via, depth ?? op.depth);
}

// Counts per operation. An operation the model cannot answer (a missing entity or relationship)
// gets zero counts and an error, so one gap does not hide the rest.
export function countCosts(model: DataModel, workload: WorkloadOp[]): OpCounts[] {
  const c = ctxOf(model);
  return workload.map((op) => {
    const base = { op: op.id, label: op.label, kind: op.kind, perSecond: op.perSecond };
    try {
      return { ...base, ...countOne(c, op) };
    } catch (e) {
      if (!(e instanceof CountError)) throw e;
      return { ...base, ...zero(), error: e.message };
    }
  });
}

// One operation's counts across a range, for the results chart. Depth: the traversal depth of a
// traverse. Count: the record count of one entity (say, users while regions stay fixed), which
// shows what grows with the data (copies to rewrite, records found by a backwards query) and what
// does not.
export type Axis = { kind: "depth" } | { kind: "count"; entity: string };
export type SeriesPoint = { x: number; counts: Counts | null };
export function countSeries(model: DataModel, op: WorkloadOp, axis: Axis, xs: number[]): SeriesPoint[] {
  return xs.map((x) => {
    try {
      if (axis.kind === "depth") {
        if (op.kind !== "traverse") throw new CountError("a depth range needs a traverse");
        return { x, counts: countOne(ctxOf(model), op, x) };
      }
      const sized = { ...model, entities: model.entities.map((e) => (e.id === axis.entity ? { ...e, count: x } : e)) };
      return { x, counts: countOne(ctxOf(sized), op) };
    } catch (e) {
      if (!(e instanceof CountError)) throw e;
      return { x, counts: null };
    }
  });
}

// Operation rate times count: the load the model puts on its stores, per second.
export const perSecond = (c: OpCounts, metric: CountMetric) => c[metric] * c.perSecond;
