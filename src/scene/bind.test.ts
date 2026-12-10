import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fanout } from "@/content/ddia-1e/ch01/scenes/fanout";
import * as model from "@/src/explainer/model";
import { bindStep, fanoutMetrics, fill, format, heldSquares, levelOf, sliderPosition, sliderValue } from "./bind";
import type { Metrics, StepSpec, StepState } from "./types";

const data = JSON.parse(readFileSync("content/ddia-1e/ch01/diagrams.json", "utf8"));
const lp = data["load-parameters"];
const base = { readsPerSecond: lp.operations[0].perSecond, postsPerSecond: lp.fanout.postsPerSecond, averageFollowers: lp.fanout.averageFollowers };

describe("format and fill", () => {
  it("formats each kind of number", () => {
    expect(format(436679.4, "int")).toBe("436,679");
    expect(format(6.823, "pct")).toBe("682%");
    expect(format(0.059, "pct")).toBe("6%");
    expect(format(0.004, "pct")).toBe("<1%");
    expect(format(6.823, "times")).toBe("6.8×");
    expect(format(6.65, "ms")).toBe("6.7 ms");
    expect(format(1500, "ms")).toBe("1.5 s");
    expect(format(Infinity, "ms")).toBe("unbounded");
    expect(format(33.45, "ratio")).toBe("33 to 1");
    expect(format(75, "x")).toBe("×75");
  });

  it("fills {metric} and {metric|format} placeholders and refuses unknown metrics", () => {
    const m: Metrics = { a: 5820, "b.c": 6.82 };
    expect(fill("{a} reads, {b.c|times} over", m)).toBe("5,820 reads, 6.8× over");
    expect(() => fill("{missing}", m)).toThrow(/missing/);
  });

  it("levels: ok below 70%, warn below 100%, bad at or above", () => {
    expect([levelOf(0.5), levelOf(0.7), levelOf(1)]).toEqual(["ok", "warn", "bad"]);
  });

  it("held work is min(util, 4) * 3 squares, none below saturation", () => {
    expect(heldSquares(0.99)).toBe(0);
    expect(heldSquares(1)).toBe(3);
    expect(heldSquares(6.8)).toBe(12);
  });
});

describe("sliders", () => {
  const s = { id: "a", label: "a", min: 1, max: 1_000_000, scale: "log" as const, input: "celebrityAudience" };
  const book = { ...s, max: 30_000_000 };
  it("log scale puts equal ratios at equal distances", () => {
    expect(sliderValue(s, 0)).toBe(1);
    expect(sliderValue(s, 0.5)).toBe(1000);
    expect(sliderValue(s, 1)).toBe(1_000_000);
    expect(sliderPosition(s, 1000)).toBeCloseTo(0.5);
  });
  it("the write design turns red about 70% along the track, not before", () => {
    const red = (t: number) => fanoutMetrics(base, sliderValue(book, t))["write.util"] >= 1;
    expect(red(0.65)).toBe(false);
    expect(red(0.75)).toBe(true);
  });
});

describe("bindStep", () => {
  const spec: StepSpec = {
    id: "x", name: "X", title: "X", tag: "setup", show: ["a"], links: {}, util: { a: "u" },
    flows: [{ link: "l", op: "fanout", rate: "r", fanout: "f" }],
    flags: [{ at: "a", text: "{u|times} over", level: "bad", when: "u" }],
    chips: [{ id: "c", label: "C", metric: "r", format: "int", levelFrom: "u" }],
    camera: { focus: ["a"] }, body: ["{r} a second"], callout: { kind: "key", text: "k" }, changed: [],
  };
  it("fills numbers from the metrics and marks chips that changed since the previous step", () => {
    const one = bindStep(spec, { u: 0.5, r: 100, f: 75 });
    expect(one.flows).toEqual([{ link: "l", op: "fanout", perSecond: 100, fanout: 75 }]);
    expect(one.flags).toEqual([]); // under capacity: no flag
    expect(one.chips[0]).toMatchObject({ value: "100", level: "ok", changed: false });
    expect(one.body).toEqual(["100 a second"]);
    const two = bindStep(spec, { u: 2, r: 300, f: 75 }, one);
    expect(two.flags).toEqual([{ at: "a", text: "2.0× over", level: "bad" }]);
    expect(two.chips[0]).toMatchObject({ value: "300", level: "bad", changed: true, before: 100 });
    expect(two.held).toEqual({});
  });
});

describe("fan-out metrics are model.ts calls", () => {
  it("every simulator number equals fanoutScene() for the same input", () => {
    for (const audience of [1, 10_000, 1_000_000]) {
      const m = fanoutMetrics(base, audience);
      const input = { ...base, celebrityAudience: audience };
      for (const d of ["read", "write", "hybrid"] as const) {
        const s = model.fanoutScene(d, input);
        expect(m[`${d}.ops`]).toBe(s.opsPerSecond);
        expect(m[`${d}.util`]).toBe(s.util);
        expect(m[`${d}.p99`]).toBe(s.overloaded ? Infinity : s.readP99Ms);
        expect(m[`${d}.lookups`]).toBe(model.lookupsPerRead(d, base));
        for (const [id, n] of Object.entries(s.nodes)) expect(m[`${d}.${id}.util`]).toBe(n.util);
      }
      expect(m["write.cacheWrites"]).toBe(model.cacheWritesPerSecond(base));
    }
  });

  it("the inputs come from diagrams.json, one value each", () => {
    const m = fanoutMetrics(base, 1);
    expect([m.reads, m.posts, m.followers]).toEqual([300000, 4600, 75]); // the book's Twitter figures
  });
});

describe("the fan-out scene", () => {
  const ids = new Set(fanout.entities.map((e) => e.id));
  const linkIds = new Set(fanout.links.map((l) => l.id));
  const bound = (audience: number) => {
    const plain = fanoutMetrics(base, 1), slid = fanoutMetrics(base, audience);
    const out: StepState[] = [];
    fanout.steps.forEach((s, k) => out.push(bindStep(s, s.control ? slid : plain, out[k - 1])));
    return out;
  };

  it("has the six steps of the prototype in order", () => {
    expect(fanout.steps.map((s) => s.tag)).toEqual(["setup", "problem", "solution", "insight", "problem", "recap"]);
  });

  it("only names entities, links and metrics that exist", () => {
    const m = fanoutMetrics(base, 1);
    for (const s of fanout.steps) {
      for (const v of [s, ...(s.panes ?? [])]) {
        for (const id of [...v.show, ...(v.ghost ?? []), ...Object.keys(v.util), ...Object.keys(v.stacks ?? {})]) expect(ids).toContain(id);
        for (const id of [...Object.keys(v.links), ...v.flows.map((f) => f.link)]) expect(linkIds).toContain(id);
        for (const key of [...Object.values(v.util), ...v.flows.flatMap((f) => [f.rate, f.fanout ?? "reads"])]) expect(m).toHaveProperty([key]);
      }
      for (const c of s.chips) expect(m).toHaveProperty([c.metric]);
      for (const id of [...s.camera.focus, ...(s.camera.phoneFocus ?? [])]) expect(s.show).toContain(id);
    }
  });

  it("every chip shows the formatted model.ts number (spec §8 numbers)", () => {
    const [load, read, write, compare, celebrity, hybrid] = bound(1);
    const chip = (s: StepState, id: string) => s.chips.find((c) => c.id === id)!.value;
    const input = { ...base, celebrityAudience: 1 };
    expect([chip(load, "reads"), chip(load, "posts"), chip(load, "followers")]).toEqual(["300,000", "4,600", "75"]);
    expect(chip(read, "store-ops")).toBe(format(model.fanoutScene("read", input).opsPerSecond, "int"));
    expect(chip(read, "store-ops")).toBe("22,504,605");
    expect(chip(read, "store-load")).toBe("4,395%");
    expect(chip(read, "lookups")).toBe("75");
    expect(read.flags[0].text).toBe("44× over capacity");
    expect(chip(write, "cache-ops")).toBe("645,005");
    expect(chip(write, "cache-load")).toBe("50%");
    expect(chip(write, "cache-writes")).toBe("345,000");
    expect(chip(write, "lookups")).toBe("1");
    expect(chip(compare, "read-p99")).toBe("unbounded");
    expect(chip(compare, "write-p99")).toBe(format(model.fanoutScene("write", input).readP99Ms, "ms"));
    expect(celebrity.flags).toEqual([]); // an audience of 1 never turns the cache red
    expect(chip(hybrid, "hybrid")).toBe(format(model.fanoutScene("hybrid", input).util, "pct"));
  });

  it("the largest audience turns the celebrity step red and leaves the hybrid flat", () => {
    const steps = bound(30_000_000);
    const celebrity = steps[4], hybrid = steps[5];
    expect(celebrity.flags[0]).toMatchObject({ at: "cache", level: "bad" });
    expect(celebrity.held.cache).toBe(12);
    expect(hybrid.chips.find((c) => c.id === "hybrid")!.level).toBe("ok");
    expect(hybrid.chips.find((c) => c.id === "write-design")!.level).toBe("bad");
  });

  it("step copy keeps sentences to 25 words and 2-4 per step", () => {
    for (const s of bound(1)) {
      expect(s.body.length).toBeGreaterThanOrEqual(2);
      expect(s.body.length).toBeLessThanOrEqual(4);
      for (const sentence of s.body.join(" ").split(/(?<=[.!?])\s+/)) expect(sentence.split(/\s+/).length).toBeLessThanOrEqual(25);
    }
  });
});

describe("what if and predict (GH-73, GH-74 contract)", () => {
  const m = fanoutMetrics(base, 5_000_000);
  const ref = { id: "ddia-1e/ch01#describing-load", title: "Describing Load" } as never;
  const step: StepSpec = {
    ...fanout.steps[2], whatIf: { label: "What if", base: "Fan-out on write", options: [
      { id: "read", label: "Fan-out on read", note: "Store load {read.util|pct}", util: { store: "read.util" }, down: ["cache"], ref },
      { id: "kept", label: "Same chips", note: "x", ours: true },
    ] },
    predict: { question: "Q", options: [{ id: "a", label: "A" }, { id: "b", label: "B" }], answer: "a", why: "Cache load {write.util|pct}", ref },
  };
  const s = bindStep(step, m);
  it("binds an option as the step's view with its own fields laid over, on the same metrics", () => {
    const [o, kept] = s.whatIf!.options;
    expect(o.down).toEqual(["cache"]);
    expect(o.util.store).toBe(m["read.util"]);
    expect(o.show).toEqual(s.show);
    expect(o.note).toBe(`Store load ${format(m["read.util"], "pct")}`);
    expect(o.ref).toBe(ref);
    expect(kept.chips).toEqual(s.chips);
    expect(kept.ours).toBe(true);
  });
  it("fills the predict explanation from the metrics", () => {
    expect(s.predict!.why).toBe(`Cache load ${format(m["write.util"], "pct")}`);
  });
});
