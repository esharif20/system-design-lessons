// GH-98: a drawing in the acceptance corpus is three files, <id>.excalidraw (Excalidraw's own export),
// <id>.png (a screenshot) and <id>.intent.json (what the learner meant, written before anything ran).
// This reads them; it never writes to the corpus.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { ComponentType } from "@/src/contracts/components";
import type { El } from "../read/suggest";

export const STYLES = ["kit", "freehand", "messy", "tempting"] as const;

// copies: other boxes the learner drew to mean more of this node (three stacked "matcher" boxes).
export const Intent = z.object({
  scenario: z.string().min(1),
  style: z.enum(STYLES),
  heldOut: z.boolean().default(false),
  nodes: z.array(z.object({ elementId: z.string().min(1), type: ComponentType, profile: z.string().optional(), label: z.string().optional(), params: z.record(z.string(), z.number()).default({}), copies: z.array(z.string()).optional() })),
  edges: z.array(
    z.object({
      from: z.string().min(1),
      to: z.string().min(1),
      ops: z.array(z.string()).optional(),
      async: z.boolean().optional(),
      order: z.number().int().nonnegative().optional(),
      fanout: z.number().int().positive().optional(),
    }),
  ),
  ignore: z.array(z.string()).default([]),
  why: z.string().default(""),
});
export type Intent = z.infer<typeof Intent>;

// generated: a board drawn by rule (boardFixtures), a smoke test only, never used to fix the reader.
export type Drawing = { id: string; elements: El[]; intent: Intent; png?: string; error?: string; generated?: boolean };

export const CORPUS_DIR = path.join(process.cwd(), "src", "whiteboard", "corpus");

// Every drawing under dir (subfolders too), by id. A drawing whose export or intent cannot be read is
// kept with `error`, so the report shows it as broken at draw→scene rather than dropping it.
export function loadCorpus(dir = CORPUS_DIR): Drawing[] {
  if (!existsSync(dir)) return [];
  const out: Drawing[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (f.name.endsWith(".intent.json")) out.push(loadDrawing(p.slice(0, -".intent.json".length)));
    }
  };
  walk(dir);
  return out;
}

export function loadDrawing(base: string): Drawing {
  const id = path.basename(base);
  const png = existsSync(`${base}.png`) ? `${base}.png` : undefined;
  let intent: Intent;
  try {
    intent = Intent.parse(JSON.parse(readFileSync(`${base}.intent.json`, "utf8")));
  } catch (e) {
    return { id, elements: [], intent: { scenario: "?", style: "kit", heldOut: false, nodes: [], edges: [], ignore: [], why: "" }, png, error: `intent: ${(e as Error).message.slice(0, 120)}` };
  }
  try {
    const doc = JSON.parse(readFileSync(`${base}.excalidraw`, "utf8")) as { type?: string; elements?: El[] };
    if (!Array.isArray(doc.elements)) throw new Error("no elements array");
    return { id, elements: doc.elements, intent, png };
  } catch (e) {
    return { id, elements: [], intent, png, error: `export: ${(e as Error).message.slice(0, 120)}` };
  }
}
