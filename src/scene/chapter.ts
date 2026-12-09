// The order a reader walks a chapter: lesson.md's steps, with each scene block's steps standing in
// for the lesson steps it covers, at the place of the first one.
import type { LessonSection, LessonStep } from "./lesson";
import type { SceneBlock } from "./types";

export type Item = {
  key: string; // "fanout-read" for a scene step, "2.3" for a lesson step
  section: number; // index into sections
  lesson: LessonStep; // the lesson step whose book example the panel shows
  name: string;
  scene?: { block: number; step: number };
};

export function chapterItems(sections: LessonSection[], blocks: SceneBlock[]): Item[] {
  const out: Item[] = [];
  sections.forEach((sec, si) => {
    for (const ls of sec.steps) {
      const b = blocks.findIndex((x) => x.covers.includes(ls.id));
      if (b < 0) { out.push({ key: ls.id, section: si, lesson: ls, name: ls.title }); continue; }
      if (blocks[b].covers[0] !== ls.id) continue; // the block was emitted at its first covered step
      blocks[b].scene.steps.forEach((st, k) => {
        const lesson = sec.steps.find((x) => x.id === (st.lesson ?? ls.id)) ?? ls;
        out.push({ key: `${blocks[b].scene.id}-${st.id}`, section: si, lesson, name: st.name, scene: { block: b, step: k } });
      });
    }
  });
  return out;
}

