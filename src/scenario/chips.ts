// GH-121: the labels of "What I understood", as placement.ts takes them: short on the board, with the
// whole of it on hover or tap.
import { around, beside, lengthOf, type Form, type Placeable, type Pt, type Rect } from "./placement";

// In screen pixels without the pan. `box`: what a part's label belongs to, with its key. `path`: the
// arrow's line. `note`: why a shape is not in the run, which may take several lines.
export type ChipIn = { key: string; text: string } & ({ box: Rect; owner: string; note?: boolean } | { path: readonly Pt[] });

const H = 22;
const NOTE = { w: 224, line: 15 };
const form = (text: string): Form => ({ text, w: Math.ceil(20 + text.length * 5.1), h: H });
const LANGUAGE = new Set(["Go", "Node"]); // what a server is written in does not say what it is

// "Queue (Kafka) · ×4 partitions · ×32 consumers" is "Kafka · 4 partitions", then "Kafka".
export function partForms(text: string): string[] {
  const [head, count] = text.split(" · ");
  const [, type, brand] = /^(.*?)(?: \((.*)\))?$/.exec(head)!;
  const name = brand && !LANGUAGE.has(brand) ? brand : type;
  return count ? [`${name} · ${count.replace("×", "")}`, name] : [name];
}
// "every request · on a cache miss" is "on a cache miss", then "on a miss"; "every request" is "all".
export function arrowForms(text: string): string[] {
  const parts = text.split(" · ");
  const says = parts[0] === "every request" ? parts.slice(1) : parts;
  if (!says.length) return [text, "all"];
  const last = says[0] === "on a cache miss" ? ["on a miss"] : says[0].includes(", ") && parts[0] === says[0] ? [`${says[0].split(", ")[0]} +${says[0].split(", ").length - 1}`] : [];
  return [...new Set([text, says.join(" · "), says[0], ...last])];
}

export function chipItems(chips: readonly ChipIn[]): Placeable[] {
  const parts = chips.flatMap((c): Placeable[] => {
    if (!("box" in c)) return [];
    const note = { text: c.text, w: NOTE.w, h: 4 + NOTE.line * Math.ceil((c.text.length * 6.2) / (NOTE.w - 24)) };
    return [{
      key: c.key, kind: "chip", owner: c.owner, near: 10, priority: 1,
      forms: c.note ? [note, form("Not in the run")] : partForms(c.text).map(form),
      spots: (size) => around(c.box, size, 6, ["below", "above"], "mid"),
    }];
  });
  // The shortest arrows have the fewest places to go.
  const arrows = chips.flatMap((c) => ("path" in c ? [c] : [])).sort((a, b) => lengthOf(a.path) - lengthOf(b.path));
  return [...parts, ...arrows.map((c): Placeable => ({ key: c.key, kind: "arrow", apart: 6, forms: arrowForms(c.text).map(form), spots: (size) => beside(c.path, size) }))];
}
