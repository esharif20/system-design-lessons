// GH-93 pilot slice: video streaming, play position. Two knobs, the viewers at the peak and how often
// the player saves; everything else follows from them in code (figures ours, for practice):
//   saves a second      = viewers / interval              20 million / 10 s = 2 million
//   resumes a second    = viewers / 2,400 s                one start per viewer about every 40 minutes
//   pieces played       = viewers / 10 s                  each piece is ten seconds of video
//   pieces uploaded     = the same at every size          studios do not follow the viewers
//   the cell that runs  = 1/200 of the service             100,000 viewers, 10,000 saves a second
//   save on pause only  = viewers / 1,200 s                a pause or stop about every 20 minutes,
//                                                          so B's write rate is interval / 1,200 of A's
// Losing up to one interval of position is the tolerance, so the loss fact moves with the interval.
import type { DesignGraph } from "@/src/contracts";
import type { VariantSpec } from "./core";
import { round2, scaleBand, swap, words } from "./core";

export const CELL = 200; // the run is 1/CELL of the service (simScale.fraction)
const START_S = 2400;
const PAUSE_S = 1200;

export const cellSaves = (viewers: number, interval: number) => Math.round(viewers / CELL / interval / 100) * 100;
const cellResumes = (viewers: number) => viewers / CELL / START_S;
const PIECE_S = 10;
const cellPieces = (viewers: number) => Math.round(viewers / CELL / PIECE_S);
// One position server takes about 2,500 saves a second with room to spare.
const servers = (saves: number) => Math.ceil(saves / 2500);
// A writer runs one save at a time, 0.5 ms each, so 1,250 a second keeps it under two thirds busy.
const writers = (saves: number) => Math.max(2, Math.ceil(saves / 1250));
// The staff budget follows the size, with room for three times the transcoders (the shift's fix) and a
// partition of the log, 50 a month, for each writer.
const budget = (viewers: number, saves: number) => Math.ceil((4100 + viewers / 16_000 + saves * 0.115) / 500) * 500 - 1200 + writers(saves) * 50;
const money = (n: number) => `$${n.toLocaleString("en-GB")}`;

export const playPosition: VariantSpec = {
  knobs: [
    { id: "viewers", label: "Watching at the peak", values: [{ value: 20e6, label: "20 million" }, { value: 14e6, label: "14 million" }, { value: 30e6, label: "30 million" }] },
    { id: "interval", label: "Save interval", values: [{ value: 10, label: "10 seconds" }, { value: 15, label: "15 seconds" }, { value: 6, label: "6 seconds" }] },
  ],
  pub(s, k, d) {
    const saves = cellSaves(k.viewers, k.interval);
    const rates = (tc: (typeof s.testCases)[number]): Record<string, number> => {
      const same = (op: string) => tc.load.operations.find((o) => o.name === op)!.share * tc.load.rps;
      return { save_position: saves, resume: cellResumes(k.viewers), play: cellPieces(k.viewers), upload: same("upload") };
    };
    const at = (tc: (typeof s.testCases)[number]) => {
      const r = rates(tc);
      const rps = Object.values(r).reduce((a, b) => a + b, 0);
      return { ...tc.load, rps, operations: tc.load.operations.map((o) => ({ ...o, share: r[o.name] / rps })) };
    };
    const was = words(cellSaves(d.viewers, d.interval));
    const usd = budget(k.viewers, saves);
    if (s.levels?.staff.costCapUsd) s.levels.staff.costCapUsd = usd;
    s.briefMd = swap(s.briefMd, `about ${words(d.viewers)} people`, `about ${words(k.viewers)} people`);
    s.testCases = s.testCases.map((tc) => ({
      ...tc,
      invariants: tc.invariants.map((i) => (i.kind === "monthly_cost_below" ? { ...i, usd } : i)),
      label: tc.label.includes(`${was} saves`) ? swap(tc.label, `${was} saves`, `${words(saves)} saves`) : tc.label,
      load: tc.id === "upload-rush" ? tc.load : at(tc), // a studio at night, whoever is watching
      // The 21:00 ramp scales with the case: saves with the save rate, starts with the viewers.
      ...(tc.schedule && { schedule: tc.schedule.map((g) => {
        const f = g.op === "resume" ? k.viewers / d.viewers : saves / cellSaves(d.viewers, d.interval);
        return { ...g, rps: Math.round(g.rps * f), ...(g.toRps !== undefined && { toRps: Math.round(g.toRps * f) }) };
      }) }),
    }));
    if (s.simScale) s.simScale = { ...s.simScale, noteMd: swap(swap(s.simScale.noteMd, `${words(d.viewers / CELL)} viewers`, `${words(k.viewers / CELL)} viewers`), `${was} saves`, `${words(saves)} saves`) };
    const every = (n: number) => `every ${n} seconds`;
    s.pairs = s.pairs.map((p) => (p.id !== "save-interval" ? p : {
      ...p,
      a: {
        title: swap(p.a.title, every(d.interval), every(k.interval)),
        md: swap(swap(p.a.md, `at most ${d.interval} seconds`, `at most ${k.interval} seconds`), `${words(d.viewers / d.interval)} writes`, `${words(round2(k.viewers / k.interval))} writes`),
      },
      patch: p.patch.map((x) => (x.op === "load" ? { ...x, factor: Number((k.interval / PAUSE_S).toFixed(4)) } : x)),
    }));
    const size = (n: DesignGraph["nodes"][number]) => (n.id === "app" ? { ...n, params: { ...n.params, instances: servers(saves) } } : n.id === "worker" ? { ...n, params: { ...n.params, instances: writers(saves) } } : n.id === "queue" ? { ...n, params: { ...n.params, partitions: writers(saves) } } : n);
    s.referenceSolutions = s.referenceSolutions.map((r) => ({
      ...r,
      graph: { ...r.graph, nodes: r.graph.nodes.map(size) },
      whyMd: [[`${was} saves`, `${words(saves)} saves`], [`${d.interval} seconds of position`, `${k.interval} seconds of position`]].reduce((t, [a, b]) => (t.includes(a) ? swap(t, a, b) : t), r.whyMd),
    }));
    return s;
  },
  hidden(h, k, d) {
    const edit = (id: string, from: string, to: string) => {
      const f = h.facts.find((x) => x.id === id);
      if (!f) return; // a fact this level does not ask
      f.answer = swap(f.answer, from, to);
      if (f.assume) f.assume = swap(f.assume, from, to);
    };
    edit("f_cost", money(budget(d.viewers, cellSaves(d.viewers, d.interval))), money(budget(k.viewers, cellSaves(k.viewers, k.interval))));
    edit("f_viewers", words(d.viewers), words(k.viewers));
    edit("f_interval", `every ${d.interval} seconds`, `every ${k.interval} seconds`);
    edit("f_loss", `last ${d.interval} seconds`, `last ${k.interval} seconds`);
    edit("f_starts", words(round2(d.viewers / START_S)), words(round2(k.viewers / START_S)));
    const rate = (k.viewers / k.interval) / (d.viewers / d.interval);
    h.estimateBands = h.estimateBands.map((b) => (b.id === "saves_per_s" ? scaleBand(b, rate) : b.id === "resumes_per_s" ? scaleBand(b, k.viewers / d.viewers) : b));
    h.rubric = h.rubric.map((r) =>
      r.id !== "r_numbers" ? r : {
        ...r,
        guide: swap(
          swap(swap(r.guide, `${words(d.viewers / d.interval)} saves`, `${words(round2(k.viewers / k.interval))} saves`), `${words(d.viewers)} viewers every ${d.interval} seconds`, `${words(k.viewers)} viewers every ${k.interval} seconds`),
          `cell's ${words(cellSaves(d.viewers, d.interval))}`,
          `cell's ${words(cellSaves(k.viewers, k.interval))}`,
        ),
      },
    );
    return h;
  },
};
