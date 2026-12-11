// GH-93: what a slice URL asks for. /practice/slices/<product>/<slice>?level=&v=&mode=
import { LEVELS, type Level } from "@/src/contracts";
import type { Mode } from "./ModeSwitch";

export type SliceQuery = { level: Level; seed: number; mode: Mode };
type Search = { [key: string]: string | string[] | undefined };

// Unknown or missing values fall back: senior (the usual bar), the authored seed, interview first.
export function sliceQuery(q: Search): SliceQuery {
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : undefined);
  const level = (LEVELS as readonly string[]).includes(one("level") ?? "") ? (one("level") as Level) : "senior";
  const v = one("v");
  const seed = v && /^\d{1,4}$/.test(v) ? Number(v) : 1;
  return { level, seed, mode: one("mode") === "build" ? "build" : "interview" };
}

export function sliceHref(product: string, slice: string, q: Partial<SliceQuery> = {}): string {
  const p = new URLSearchParams();
  if (q.level) p.set("level", q.level);
  if (q.seed && q.seed > 1) p.set("v", String(q.seed));
  if (q.mode === "build") p.set("mode", "build");
  const s = p.toString();
  return `/practice/slices/${product}/${slice}${s ? `?${s}` : ""}`;
}
