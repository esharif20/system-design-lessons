import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ch01 } from "@/content/ddia-1e/ch01/chapter";
import { ch02 } from "@/content/ddia-1e/ch02/chapter";
import { ch03 } from "@/content/ddia-1e/ch03/chapter";
import { bindStep } from "./bind";
import { chapterItems } from "./chapter";
import { CHAPTERS } from "./chapters";
import { collectLinkTags } from "./labels";
import { parseLesson, sentences } from "./lesson";

const sections = parseLesson(readFileSync("content/ddia-1e/ch01/lesson.md", "utf8"));
const items = chapterItems(sections, ch01.blocks);

describe("chapter 1 order", () => {
  it("every lesson step is taught, by a scene step or its own text, in the book's order", () => {
    const taught = new Set(items.map((x) => x.lesson.id));
    for (const s of sections.flatMap((x) => x.steps)) expect(taught, s.id).toContain(s.id);
    const order = items.map((x) => x.lesson.id).map((id) => id.split(".").map(Number)).map(([a, b]) => a * 100 + b);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("puts the Twitter scene under Scalability at Describing Load, where the book has it", () => {
    const first = items.findIndex((x) => x.scene?.block === ch01.blocks.findIndex((b) => b.scene.id === "fanout"));
    expect(items[first].key).toBe("fanout-load");
    expect(sections[items[first].section].title).toBe("Scalability");
    expect(items[first - 1].lesson.id).toBe("3.2");
    expect(items.filter((x) => x.key.startsWith("fanout-")).length).toBe(6);
    expect(ch01.blocks.find((b) => b.scene.id === "fanout")).toMatchObject({ title: "Twitter's home timelines", featured: true });
  });

  it("every scene step appears once", () => {
    const total = ch01.blocks.reduce((n, b) => n + b.scene.steps.length, 0);
    expect(items.filter((x) => x.scene).length).toBe(total);
  });

  it("keys are unique, so ?step= addresses one step", () => {
    expect(new Set(items.map((x) => x.key)).size).toBe(items.length);
  });
});

describe("chapter 2 order and copy", () => {
  const sections2 = parseLesson(readFileSync("content/ddia-1e/ch02/lesson.md", "utf8"));
  const items2 = chapterItems(sections2, ch02.blocks);

  it("every lesson step is taught once, in the book's order", () => {
    const taught = new Set(items2.map((x) => x.lesson.id));
    for (const s of sections2.flatMap((x) => x.steps)) expect(taught, s.id).toContain(s.id);
    const order = items2.map((x) => x.lesson.id.split(".").map(Number)).map(([a, b]) => a * 100 + b);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(items2.filter((x) => x.scene).length).toBe(ch02.blocks.reduce((n, b) => n + b.scene.steps.length, 0));
    expect(new Set(items2.map((x) => x.key)).size).toBe(items2.length);
  });

  // GH-41: 2-4 sentences per step, none over 25 words.
  it.each(ch02.blocks.flatMap((b) => b.scene.steps.map((s) => ({ name: `${b.scene.id}/${s.id}`, body: s.body }))))("$name: short step text", ({ body }) => {
    const said = body.flatMap((p) => sentences(p));
    expect(said.length).toBeGreaterThanOrEqual(2);
    expect(said.length).toBeLessThanOrEqual(4);
    for (const s of said) expect(s.split(/\s+/).length, s).toBeLessThanOrEqual(25);
  });
});

describe("chapter 3 order and copy", () => {
  const sections3 = parseLesson(readFileSync("content/ddia-1e/ch03/lesson.md", "utf8"));
  const items3 = chapterItems(sections3, ch03.blocks);
  const ids = sections3.flatMap((x) => x.steps.map((s) => s.id));

  it("binds only the plan's fixed step ids, and every lesson step is taught once, in order", () => {
    for (const b of ch03.blocks) for (const id of b.covers) expect(ids, `${b.scene.id} covers ${id}`).toContain(id);
    for (const b of ch03.blocks) for (const s of b.scene.steps) expect(b.covers, `${b.scene.id}/${s.id}`).toContain(s.lesson);
    const taught = new Set(items3.map((x) => x.lesson.id));
    for (const id of ids) expect(taught, id).toContain(id);
    const order = items3.map((x) => x.lesson.id.split(".").map(Number)).map(([a, b]) => a * 100 + b);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(items3.filter((x) => x.scene).length).toBe(ch03.blocks.reduce((n, b) => n + b.scene.steps.length, 0));
    expect(new Set(items3.map((x) => x.key)).size).toBe(items3.length);
  });

  it("every scene has at least one what-if and exactly one predict", () => {
    for (const b of ch03.blocks) {
      expect(b.scene.steps.some((s) => s.whatIf), b.scene.id).toBe(true);
      expect(b.scene.steps.filter((s) => s.predict).length, b.scene.id).toBe(1);
    }
  });

  it.each(ch03.blocks.flatMap((b) => b.scene.steps.map((s) => ({ name: `${b.scene.id}/${s.id}`, body: s.body }))))("$name: short step text", ({ body }) => {
    const said = body.flatMap((p) => sentences(p));
    expect(said.length).toBeGreaterThanOrEqual(2);
    expect(said.length).toBeLessThanOrEqual(4);
    for (const s of said) expect(s.split(/\s+/).length, s).toBeLessThanOrEqual(25);
  });
});

describe("chapter 3 packets show operations, not rates", () => {
  it.each(ch03.blocks.map((b) => ({ name: b.scene.id, b })))("$name: no n/s tags, even with reduced motion", ({ b }) => {
    const m = b.metrics(b.base ?? 1);
    for (const s of b.scene.steps) {
      const st = bindStep(s, m);
      const views = [st, ...(st.panes ?? []), ...(st.whatIf?.options ?? [])];
      for (const v of views) expect(collectLinkTags(v, b.scene.links, true).filter((t) => t.text.endsWith("/s")), `${b.scene.id}/${s.id}`).toEqual([]);
    }
  });
});

// Chip labels stay on screen while a prediction is asked (only values are masked), so no label may
// carry the answer: neither the answer's words nor its numbers, spelt either way.
const NUM_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const normal = (t: string) => t.toLowerCase().replace(/\b[a-z]+\b/g, (w) => { const k = NUM_WORDS.indexOf(w); return k >= 0 ? String(k) : w; });
const STOP = new Set(["a", "an", "the", "of", "it", "is", "to", "in", "on", "at", "and", "or", "only", "no", "not"]);
describe("chip labels never give a prediction away", () => {
  const cases = Object.entries(CHAPTERS).flatMap(([ch, o]) => o.blocks.flatMap((b) => b.scene.steps.filter((s) => s.predict).map((s) => ({ name: `${ch} ${b.scene.id}/${s.id}`, s }))));
  it.each(cases)("$name", ({ s }) => {
    const p = s.predict!;
    const answer = normal(p.options.find((o) => o.id === p.answer)!.label);
    const tokens = answer.split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w));
    for (const c of s.chips) {
      const label = normal(c.label).split(/[^a-z0-9]+/);
      const hit = tokens.filter((t) => /\d/.test(t) && label.includes(t));
      expect(hit, `chip "${c.label}" shows the answer "${answer}"`).toEqual([]);
      if (tokens.length) expect(tokens.every((t) => label.includes(t)), `chip "${c.label}" spells the answer`).toBe(false);
    }
  });
});
