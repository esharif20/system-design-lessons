// Every lesson and chapter-map block says what it is and why it is there (GH-56).
import { describe, expect, it } from "vitest";
import { ch01Map } from "@/content/ddia-1e/ch01/scenes/map";
import { ch02Map } from "@/content/ddia-1e/ch02/scenes/map";
import { ch03Map } from "@/content/ddia-1e/ch03/scenes/map";
import { CHAPTERS } from "./chapters";

const scenes = [...Object.values(CHAPTERS).flatMap((c) => c.blocks.map((b) => b.scene)), ch01Map.scene, ch02Map.scene, ch03Map.scene];

// A full stop, question or exclamation mark followed by more text starts another sentence.
const sentences = (text: string) => text.trim().split(/[.!?]["’”)]*\s+/).length;
const words = (text: string) => text.trim().split(/\s+/).length;

function problems({ explain }: (typeof scenes)[number]["entities"][number]): string[] {
  if (!explain) return ["no explain"];
  const out: string[] = [];
  const n = words(explain.line);
  if (n < 4 || n > 10) out.push(`line has ${n} words`);
  if (explain.why.length < 1 || explain.why.length > 3) out.push(`why has ${explain.why.length} entries`);
  for (const why of explain.why) if (sentences(why) !== 1) out.push(`not one sentence: ${why}`);
  return out;
}

describe("block explanations", () => {
  it.each(scenes.map((s) => [s.id, s] as const))("%s", (id, scene) => {
    expect(scene.entities.flatMap((e) => problems(e).map((p) => `${id}/${e.id}: ${p}`))).toEqual([]);
  });
});
