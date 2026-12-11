// What a run leaves out of the board (GH-92): the converter (src/whiteboard/toGraph.ts) only says
// "Ignored a rectangle..." in words. This finds the same elements by id, so the page can say "2 drawn
// things are not in this run" and take the learner to each one. Same rules as the converter, read only.
import { isOutline, type El } from "@/src/whiteboard/outline";
import type { CanvasElement } from "@/src/whiteboard/types";

export type LeftOut = { elementId: string; label: string; why: string };

type Any = CanvasElement & { text?: string; groupIds?: readonly string[] };
const sdmType = (e: Any) => {
  const s = e.customData?.sdm as Record<string, unknown> | undefined;
  return !!s && typeof s === "object" && "type" in s;
};
const NAME: Record<string, string> = { rectangle: "box", ellipse: "ellipse", diamond: "diamond", text: "text", freedraw: "drawing", line: "line", arrow: "arrow", image: "image", frame: "frame" };

export function leftOut(elements: readonly CanvasElement[]): LeftOut[] {
  const live = (elements as readonly Any[]).filter((e) => !e.isDeleted);
  const textOf = new Map<string, string>();
  for (const e of live) if (e.type === "text" && e.containerId && e.text) textOf.set(e.containerId, e.text.trim());
  // Elements an arrow may bind to and still reach a component: the component itself, or its outline.
  const groupsWithNode = new Set(live.filter(sdmType).map((e) => e.groupIds?.[0]).filter(Boolean) as string[]);
  const reaches = new Set(live.filter((e) => sdmType(e) || (isOutline(e as El) && groupsWithNode.has(e.groupIds?.[0] ?? ""))).map((e) => e.id));
  const cards = new Set(live.filter((e) => e.customData?.sdmEntity).map((e) => e.id));
  const out: LeftOut[] = [];
  for (const e of live) {
    if (e.type === "text" && e.containerId) continue;
    if (e.customData?.sdmPart || e.customData?.sdmEntity) continue;
    const label = textOf.get(e.id) ?? (e.type === "text" ? (e.text ?? "").trim() : "");
    const name = NAME[e.type] ?? e.type;
    if (e.type === "arrow") {
      if ((e.startBinding && cards.has(e.startBinding.elementId)) || (e.endBinding && cards.has(e.endBinding.elementId))) continue;
      const ok = !!e.startBinding && reaches.has(e.startBinding.elementId) && !!e.endBinding && reaches.has(e.endBinding.elementId);
      if (!ok) out.push({ elementId: e.id, label: label ? `arrow "${label}"` : "an arrow", why: "not attached to a component at both ends" });
      continue;
    }
    if (!sdmType(e)) out.push({ elementId: e.id, label: label ? `${e.type === "text" ? "note" : name} "${label.slice(0, 40)}"` : `a ${name}`, why: e.type === "text" ? "a note, not a component" : "drawn, not a component from the palette" });
  }
  return out;
}

export const leftOutLine = (n: number) => `${n} drawn thing${n === 1 ? " is" : "s are"} not in this run`;
