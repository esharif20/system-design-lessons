// The drawing corpus (GH-98): real drawings made in the board, each with the intent written before
// anything was run. This module only loads files; it never reads a board, so it can sit beside the
// reader's tests without telling them anything.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type Style = "kit" | "freehand" | "messy" | "tempting";
export const STYLES: readonly Style[] = ["kit", "freehand", "messy", "tempting"];

export type IntentNode = {
  elementId: string;
  type: string;
  label: string;
  params: Record<string, number>;
  // Further boxes drawn as copies of this one; they mean replicas or instances, never new nodes.
  copies?: string[];
};
export type IntentEdge = {
  from: string;
  to: string;
  ops: string[];
  async: boolean;
  // The cache node this edge is the fallback for (cache-aside: read here on a miss there).
  missOf?: string;
  fanout?: number;
  // The arrows or lines on the board that draw this edge.
  elementIds?: string[];
};
export type Intent = {
  scenario: string;
  style: Style;
  heldOut: boolean;
  nodes: IntentNode[];
  edges: IntentEdge[];
  ignore: string[];
  why: string;
};
export type SceneElement = { id: string; type: string; isDeleted?: boolean; containerId?: string | null; text?: string } & Record<string, unknown>;
export type Drawing = { id: string; dir: string; intent: Intent; elements: SceneElement[]; png: string };

export const CORPUS_DIR = join(process.cwd(), "src/whiteboard/corpus");

export function loadCorpus(dir = CORPUS_DIR): Drawing[] {
  const out: Drawing[] = [];
  for (const sub of readdirSync(dir, { withFileTypes: true })) {
    if (!sub.isDirectory()) continue;
    const d = join(dir, sub.name);
    for (const f of readdirSync(d).filter((n) => n.endsWith(".intent.json")).sort()) {
      const id = f.replace(/\.intent\.json$/, "");
      const intent = JSON.parse(readFileSync(join(d, f), "utf8")) as Intent;
      const scene = JSON.parse(readFileSync(join(d, `${id}.excalidraw`), "utf8")) as { elements: SceneElement[] };
      out.push({ id, dir: d, intent, elements: scene.elements, png: join(d, `${id}.png`) });
    }
  }
  return out;
}
