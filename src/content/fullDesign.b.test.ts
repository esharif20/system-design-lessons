// GH-116, lane b: the same promises as fullDesign.test.ts. Every box of a full design is missed by a
// check or marked as reviewed, the cheapest way round a box fails a named check, and no weaker design
// passes by being scaled up, with no budget to stop it.
import { describe, expect, it } from "vitest";
import type { DesignGraph, TestCase } from "@/src/contracts";
import { withWork } from "@/src/scenario/work";
import { variantId } from "@/src/scenario/variants/core";
import { billFor } from "@/src/sim/bill";
import { simulate } from "@/src/sim/des";
import { breakingPoint } from "@/src/slices/sweep";
import { dropped, failed, joined, merged, set } from "./designEdits";
import { loadScenario } from "./index";
import { loadHidden } from "@/src/content/hidden";

type Edit = (g: DesignGraph) => DesignGraph;
type Row = {
  id: string;
  best: string;
  sizes?: number[]; // which variants to run; the first three if left out
  tested: string[]; // labels, in the design's order
  weak: string[];
  outage: string; // the case every weak design fails on errors, whatever its size
  round: [why: string, edit: Edit, check: string][]; // cheaper designs, each with the check that says no
  same: [label: string, edit: Edit][]; // reviewed boxes: the run really is the same without them
};
// Sent on without waiting, straight past the box.
const direct = (edge: string, to: string, gone: string): Edit => (g) => {
  const d = dropped(g, gone);
  return { ...d, edges: [...d.edges, { ...g.edges.find((e) => e.id === edge)!, to, async: true }] };
};

const ROWS: Row[] = [
  {
    id: "slice.player-profiles.launch-night.mid",
    best: "full-design",
    tested: ["Picture edge", "Picture store", "Profile service", "Hot profiles", "Profiles", "Login queue", "Streak counter", "Streak store"],
    weak: ["every-read", "count-inline"],
    outage: "streak-store-down",
    round: [
      ["pictures straight from the file store", (g) => joined(g, "edge"), "picture_p99"],
      ["pictures kept in the profiles database", (g) => merged(g, "pictures", "db"), "errors"],
      ["no cache and one database", (g) => joined(g, "cache"), "lookup_p99"],
      ["lookups in the registration service", (g) => merged(g, "app", "signup"), "lookup_p99"],
      ["logins the queue writes to the store, with no worker", (g) => joined(g, "streaks"), "errors"],
      ["logins written by the profile service", (g) => joined(joined(g, "streaks"), "queue"), "errors"],
      ["logins sent straight to the workers", direct("e_login", "streaks", "queue"), "errors"],
      ["streaks in the profiles database, scaled up", (g) => set(merged(g, "logins", "db"), "db", { shards: 2, replicas: 2 }), "errors"],
    ],
    same: [["Load balancer", (g) => joined(g, "lb")], ["Registration service", (g) => merged(g, "signup", "app")]],
  },
  {
    id: "slice.consistent-hashing.write-wall.mid",
    best: "full-design",
    tested: ["Photo store", "Message service", "Messages by conversation", "Index queue", "Indexer", "Search index"],
    weak: ["replicas", "queued", "sharded"],
    outage: "index-down",
    round: [
      ["photos kept in the message database", (g) => merged(g, "photos", "db"), "errors"],
      ["one database and five replicas", (g) => set(g, "db", { shards: 1, replicas: 5 }), "save_p99"],
      ["saves in the search service", (g) => merged(g, "app", "finder"), "save_p99"],
      ["batches sent straight to the indexer", direct("e_index_q", "indexer", "queue"), "errors"],
      ["batches the queue writes to the index, with no worker", (g) => joined(g, "indexer"), "errors"],
      ["batches that wait for the index", (g) => joined(g, "queue"), "errors"],
      ["search in the message database", (g) => merged(g, "index", "db"), "errors"],
    ],
    same: [["Load balancer", (g) => joined(g, "lb")], ["Shard map", (g) => joined(g, "map")], ["Search service", (g) => merged(g, "finder", "app")]],
  },
  {
    id: "slice.video-streaming.play-position.mid",
    best: "cache-and-log",
    sizes: [1, 5, 9], // the first, the smallest and the largest
    tested: ["Video edge", "Video store", "Position service", "Transcode queue", "Transcoders", "Save log", "Writers", "Position history"],
    weak: ["one-database", "sharded-database"],
    outage: "store-down",
    round: [
      ["video straight from the file store", (g) => joined(g, "edge"), "play_p99"],
      ["video kept in the positions database", (g) => merged(g, "videos", "db"), "errors"],
      ["uploads sent straight to the transcoders", direct("e_job", "transcoder", "jobs"), "errors"],
      ["uploads that nothing transcodes", (g) => joined(g, "transcoder"), "errors"],
      ["uploads written straight to the store, waiting", (g) => joined(joined(g, "transcoder"), "jobs"), "errors"],
      ["uploads written straight to the store, not waiting", (g) => direct("e_job", "videos", "jobs")(joined(g, "transcoder")), "errors"],
      ["uploads transcoded by the position writers", (g) => merged(g, "transcoder", "worker"), "errors"],
      // The review's cheapest board: edge, store, one service, the log and the history.
      ["the five-box design", (g) => merged(["lb", "cache", "worker", "transcoder", "jobs"].reduce(joined, g), "uploader", "app"), "errors"],
      ["saves sent straight to the writers", direct("e_save_q", "worker", "queue"), "errors"],
      ["saves the queue writes to the store, with no worker", (g) => joined(g, "worker"), "errors"],
      ["saves that go to the cache and no further", (g) => dropped(g, "db"), "errors"],
    ],
    same: [["Load balancer", (g) => joined(g, "lb")], ["Latest positions", (g) => joined(g, "cache")], ["Upload service", (g) => merged(g, "uploader", "app")]],
  },
];

const SIZES = [1, 2, 3];
const seeded = (cases: TestCase[]) => [1, 2, 3].flatMap((seed) => cases.map((tc) => ({ ...tc, seed })));
const unbudgeted = (cases: TestCase[]) => cases.map((tc) => ({ ...tc, invariants: tc.invariants.filter((i) => i.kind !== "monthly_cost_below") }));

describe.each(ROWS)("$id", ({ id, best, sizes = SIZES, tested, weak, outage, round, same }) => {
  const at = (v: number) => {
    const s = loadScenario(variantId(id, v));
    // As a learner's board is run: hit rates and service times come from the work.
    const on = (g: DesignGraph) => withWork(g, { work: s.work, cases: s.testCases });
    const ref = (r: string) => s.referenceSolutions.find((x) => x.id === r)!.graph;
    return { s, on, ref, full: ref(best) };
  };
  const { s, on, full } = at(1);
  const boxes = full.nodes.filter((n) => n.type !== "client");
  const review = s.reviewOnly!.map((r) => r.label);

  it("has 9 to 12 boxes, and gives a reason for each one the run cannot test", () => {
    expect(boxes.length).toBeGreaterThanOrEqual(9);
    expect(boxes.length).toBeLessThanOrEqual(12);
    for (const r of s.reviewOnly!) {
      expect(boxes.find((n) => n.label === r.label)?.type, r.label).toBe(r.type);
      expect(r.why.length).toBeGreaterThan(40);
    }
    expect(boxes.map((n) => n.label!).filter((l) => !review.includes(l))).toEqual(tested);
    expect(same.map(([l]) => l).sort()).toEqual([...review].sort());
  });
  it.each(tested)("fails a check without the %s", (label) => {
    expect(failed(on(dropped(full, boxes.find((n) => n.label === label)!.id)), unbudgeted(s.testCases))).not.toEqual([]);
  });
  it.each(round)("fails on every size and seed with %s", (_why, edit, check) => {
    for (const v of sizes) {
      const x = at(v);
      for (const seed of [1, 2, 3]) expect(failed(x.on(edit(x.full)), unbudgeted(x.s.testCases).map((tc) => ({ ...tc, seed }))), `size ${v}, seed ${seed}`).toContain(check);
    }
  }, 120_000);
  it.each(same)("still passes every check without the %s, so it is marked as reviewed", (_label, edit) => {
    for (const m of [5000, 50_000]) expect(failed(on(edit(full)), seeded(s.testCases), m)).toEqual([]);
  }, 120_000);
  it.each(sizes)("every weaker design loses work in the outage, however it is scaled (size %i)", (v) => {
    const x = at(v);
    for (const w of weak) for (const shards of [1, 2, 4, 8]) for (const replicas of [1, 2, 3, 4]) for (const instances of [8, 14]) {
      const g = x.on(set(set(x.ref(w), "db", { shards, replicas }), "app", { instances }));
      expect(failed(g, unbudgeted(x.s.testCases.filter((t) => t.id === outage))), `${w}: ${shards} shards, ${replicas} replicas, ${instances} servers`).toContain("errors");
    }
  }, 240_000);
  it.each(sizes)("holds every case on every seed itself (size %i)", (v) => {
    const x = at(v);
    for (const m of [4000, 5000, 50_000]) expect(failed(x.on(x.full), seeded(x.s.testCases), m), `${m} requests`).toEqual([]);
  }, 120_000);
  it.each(sizes)("breaks at the same load within one step on seeds 1 to 3 (size %i)", async (v) => {
    const x = at(v);
    const xs: number[] = [];
    for (const seed of [1, 2, 3]) xs.push((await breakingPoint(x.on(x.full), x.s.testCases.map((tc) => ({ ...tc, seed })), async (d, tc, maxRequests) => simulate(d, tc, { maxRequests }))).at!);
    expect(Math.min(...xs)).toBeGreaterThan(1);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(0.1 + 1e-9);
  }, 120_000);
});

// Two other answers pass, and the text says so rather than hiding them (GH-116 review).
describe("honest alternatives", () => {
  it.each(SIZES)("player profiles holds with no cache and more replicas, and costs more (size %i)", (v) => {
    const s = loadScenario(variantId("slice.player-profiles.launch-night.mid", v));
    const full = s.referenceSolutions.find((r) => r.id === "full-design")!;
    const on = (g: DesignGraph) => withWork(g, { work: s.work, cases: s.testCases });
    const replicas = set(joined(full.graph, "cache"), "db", { replicas: 4 });
    expect(failed(on(replicas), seeded(s.testCases))).toEqual([]);
    const cost = (g: DesignGraph) => billFor(on(g), s.testCases[0]).cellsGbp; // the boxes; the data sent out is the same
    expect(cost(replicas)).toBeGreaterThan(1.1 * cost(full.graph));
    expect(full.whyMd).toMatch(/replicas/);
  }, 120_000);
  it("player profiles keeps every login while the streak store is down, but cannot show a streak, and says so", () => {
    const s = loadScenario("slice.player-profiles.launch-night.mid");
    const full = s.referenceSolutions.find((r) => r.id === "full-design")!;
    const r = simulate(withWork(full.graph, { work: s.work, cases: s.testCases }), s.testCases.find((t) => t.id === "streak-store-down")!, { maxRequests: 50_000 });
    expect(r.ops.login_event.errorRate).toBe(0);
    expect(r.ops.streak.errorRate).toBeGreaterThan(0.2);
    expect(full.whyMd).toMatch(/cannot show anyone their streak/);
  });
  it.each(SIZES)("the message store holds on Cassandra, which shards inside itself (size %i)", (v) => {
    const s = loadScenario(variantId("slice.consistent-hashing.write-wall.mid", v));
    const full = s.referenceSolutions.find((r) => r.id === "full-design")!;
    const g: DesignGraph = { ...full.graph, nodes: full.graph.nodes.map((n) => (n.id === "db" ? { ...n, profile: "cassandra", params: { shards: 2 } } : n)) };
    expect(failed(withWork(g, { work: s.work, cases: s.testCases }), seeded(s.testCases))).toEqual([]);
    const h = loadHidden(s.id);
    for (const text of [full.whyMd, h.facts.map((f) => f.answer).join(" "), h.rubric.find((r) => r.id === "r_shard")!.guide, h.rubric.find((r) => r.id === "r_count")!.guide]) expect(text).toMatch(/Cassandra/);
  }, 120_000);
});

// The twin teaches the URL shortener's lesson, but it is not the same drawing under other names.
it("player profiles is not the URL shortener box for box", () => {
  const kinds = (id: string) => loadScenario(id).referenceSolutions.find((r) => r.id === "full-design")!.graph.nodes.map((n) => n.type).sort();
  const [twin, url] = [kinds("slice.player-profiles.launch-night.mid"), kinds("slice.url-shortener.redirect-storm.mid")];
  expect(twin).not.toEqual(url);
  expect(twin).toEqual(expect.arrayContaining(["cdn", "object_store"]));
  expect(url).not.toEqual(expect.arrayContaining(["cdn"]));
});
