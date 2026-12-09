import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ch01 } from "@/content/ddia-1e/ch01/chapter";
import { chapterItems } from "./chapter";
import { parseLesson } from "./lesson";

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
