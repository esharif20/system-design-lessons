// Labels the rules cannot place (GH-94 stage 5): kept on this device only, so we learn which words
// learners use before deciding whether a model call (about 0.03p each, measured for GH-99) is worth it.
// Nothing leaves the browser.
import { aliasOf } from "./aliases";
import { isComponent, scene } from "./suggest";
import type { CanvasElement } from "../types";

const SHAPES = new Set(["rectangle", "ellipse", "diamond"]);

// Plain labelled shapes whose label matches no alias, with the shape they are written in.
export function unresolvedBoxes(elements: readonly CanvasElement[]): { elementId: string; label: string }[] {
  const s = scene(elements);
  const out: { elementId: string; label: string }[] = [];
  for (const e of s.live) {
    if (!SHAPES.has(e.type) || isComponent(e) || e.customData?.sdmPart || e.customData?.sdmEntity || e.customData?.sdmCopyOf) continue;
    const label = s.textOf.get(e.id);
    if (label && !aliasOf(label)) out.push({ elementId: e.id, label });
  }
  return out;
}

export const unresolvedLabels = (elements: readonly CanvasElement[]): string[] => unresolvedBoxes(elements).map((b) => b.label);

type Store = Pick<Storage, "getItem" | "setItem">;
export const LOG_KEY = "board:unresolved";
export const LOG_MAX = 200; // distinct labels kept; the least seen go first

export const norm = (l: string) => l.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 60);

export function readLog(store: Store): Record<string, number> {
  try {
    const v = JSON.parse(store.getItem(LOG_KEY) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

// Counts each label once per call (one board read), keeping the LOG_MAX most seen.
export function logUnresolved(store: Store, labels: readonly string[]): Record<string, number> {
  const log = readLog(store);
  for (const l of new Set(labels.map(norm).filter(Boolean))) log[l] = (log[l] ?? 0) + 1;
  const kept = Object.fromEntries(Object.entries(log).sort((a, b) => b[1] - a[1]).slice(0, LOG_MAX));
  store.setItem(LOG_KEY, JSON.stringify(kept));
  return kept;
}
