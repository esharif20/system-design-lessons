import { describe, expect, it } from "vitest";
import { arrowForms, chipItems, partForms, type ChipIn } from "./chips";
import { place, type Line, type Rect } from "./placement";

const box = (x: number, y: number): Rect => ({ x, y, w: 92, h: 52 });
const part = (key: string, text: string, b: Rect): ChipIn => ({ key, text, box: b, owner: key });
const put = (chips: ChipIn[], boxes: Record<string, Rect>, more: { lines?: Line[]; rects?: Rect[] } = {}) => place(chipItems(chips), { boxes: Object.entries(boxes).map(([key, b]) => ({ key, ...b })), ...more });

describe("the labels of What I understood (GH-121, GH-123)", () => {
  it("say it short, then shorter", () => {
    expect(partForms("Queue (Kafka) · ×4 partitions · ×32 consumers")).toEqual(["Kafka · 4 partitions", "Kafka"]);
    expect(partForms("App server (Go) · ×6 instances")).toEqual(["App server · 6 instances", "App server"]);
    expect(partForms("Client")).toEqual(["Client"]);
    expect(arrowForms("every request · on a cache miss")).toEqual(["every request · on a cache miss", "on a cache miss", "on a miss"]);
    expect(arrowForms("every request")).toEqual(["every request", "all"]);
    expect(arrowForms("redirect, click_event · async, no wait")).toEqual(["redirect, click_event · async, no wait", "redirect, click_event", "redirect +1"]);
  });
  it("sit under their box, and an arrow's above its middle", () => {
    const boxes = { a: box(0, 0), b: box(400, 0) };
    const at = put([part("a", "Client", boxes.a), { key: "e", text: "every request", path: [[92, 26], [400, 26]] }], boxes, { lines: [[92, 26, 400, 26]] });
    const [a, e] = [at.get("a")!, at.get("e")!];
    expect([a.text, a.x + a.w / 2, a.y]).toEqual(["Client", 46, 58]);
    expect(e.x + e.w / 2).toBe(246);
    expect(e.y + e.h).toBeLessThan(26);
  });
  it("never sit where they would read as another box's", () => {
    // One box over another, with a label's room between them: neither uses it.
    const boxes = { upper: box(0, 0), lower: box(0, 86) };
    const at = put([part("lower", "App server", boxes.lower), part("upper", "Client", boxes.upper)], boxes);
    expect(at.get("lower")!.y).toBeGreaterThan(138);
    expect(at.get("upper")!.y).toBeLessThan(0);
  });
  it("say why a shape is not in the run, in full or in short", () => {
    const b = box(0, 0);
    const chip: ChipIn = { ...part("a", "Not in the run: no arrow joins it to the rest of the design", b), note: true } as ChipIn;
    expect(put([chip], { a: b }).get("a")!.text).toMatch(/no arrow/);
    const near = [{ x: -300, y: 82, w: 700, h: 10 }, { x: -300, y: -40, w: 700, h: 10 }, { x: 97, y: -40, w: 10, h: 130 }, { x: -15, y: -40, w: 10, h: 130 }];
    expect(put([chip], { a: b }, { rects: near }).get("a")?.text ?? "Not in the run").toBe("Not in the run");
  });
  it("are left out where there is no room at all", () => {
    expect(put([part("a", "Cache (Redis)", box(0, 0)), { key: "e", text: "every request", path: [[0, 0], [90, 0]] }], {}, { rects: [{ x: -500, y: -500, w: 1000, h: 1000 }] }).size).toBe(0);
  });
});
