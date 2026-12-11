// Labels the rules cannot place, read by a small model (owner, 11 Dec 2026; research
// diagram-to-sim.md section 6). Only the unresolved labels and the component types drawn next to them
// leave the browser, never the board. The answer becomes a card ("AI suggests: cache") that the
// learner taps to use; nothing is applied without the tap. Answers are cached per label, in memory
// and in local storage, so a label is asked about once. Any refusal (signed out, owner only, a cap)
// or failure leaves the board with the rules alone, as before.
import { z } from "zod";
import { COMPONENT_TYPES, ComponentType } from "@/src/contracts/components";
import type { CanvasElement } from "../types";
import { aliasOf } from "./aliases";
import { keyOf } from "./candidates";
import { isComponent, scene, type El, type Suggestion } from "./suggest";
import { norm, unresolvedBoxes } from "./unresolved";

export const LABEL_TYPES = [...COMPONENT_TYPES, "note"] as const;
export const LabelType = z.enum(LABEL_TYPES);
export type LabelType = z.infer<typeof LabelType>;

// At most this many labels a call: a board has a handful, and the prompt stays small.
export const MAX_LABELS = 12;
const MAX_NEAR = 8;

// POST /api/labels. `near` is the types of the components arrows join this label to, nothing else.
export const LabelRequest = z
  .object({
    items: z
      .array(z.object({ label: z.string().trim().min(1).max(60), near: z.array(ComponentType).max(MAX_NEAR) }).strict())
      .min(1)
      .max(MAX_LABELS),
  })
  .strict();
export type LabelRequest = z.infer<typeof LabelRequest>;

// What the model must return, and what the route returns: one of our types or "note", with a reason
// short enough for a card.
export const LabelAnswer = z.object({ label: z.string(), type: LabelType, reason: z.string().min(1).max(200) }).strict();
export type LabelAnswer = z.infer<typeof LabelAnswer>;
export const LabelReply = z.object({ answers: z.array(LabelAnswer).max(MAX_LABELS) }).strict();
export type LabelReply = z.infer<typeof LabelReply>;

// The type a neighbour already has: a palette component, or a label the dictionary places.
function typeOf(e: El | undefined, textOf: ReadonlyMap<string, string>): ComponentType | undefined {
  if (!e) return undefined;
  const t = (e.customData?.sdm as { type?: string } | undefined)?.type;
  if (isComponent(e) && ComponentType.safeParse(t).success) return t as ComponentType;
  const label = textOf.get(e.id);
  return label ? aliasOf(label)?.type : undefined;
}

// Unresolved labels, one item per normalised label, with the types drawn next to any box that bears it.
export function labelItems(elements: readonly CanvasElement[]): { items: LabelRequest["items"]; boxes: Map<string, string[]> } {
  const s = scene(elements);
  const at = (b: { elementId: string } | null | undefined) => (b ? s.byId.get(s.owner.get(b.elementId) ?? b.elementId) : undefined);
  const near = new Map<string, Set<ComponentType>>();
  const boxes = new Map<string, string[]>();
  const label = new Map<string, string>();
  for (const { elementId, label: l } of unresolvedBoxes(elements)) {
    const key = norm(l);
    if (!key) continue;
    if (!label.has(key)) label.set(key, l.replace(/\s+/g, " ").trim().slice(0, 60));
    boxes.set(key, [...(boxes.get(key) ?? []), elementId]);
    const types = near.get(key) ?? new Set<ComponentType>();
    for (const a of s.live) {
      if (a.type !== "arrow") continue;
      const [from, to] = [at(a.startBinding), at(a.endBinding)];
      const other = from?.id === elementId ? to : to?.id === elementId ? from : undefined;
      const t = typeOf(other, s.textOf);
      if (t) types.add(t);
    }
    near.set(key, types);
  }
  const items = [...label.entries()].slice(0, MAX_LABELS).map(([k, l]) => ({ label: l, near: [...(near.get(k) ?? [])].sort().slice(0, MAX_NEAR) }));
  return { items, boxes };
}

// Cards from the model's answers. A box a rule already reads by its name keeps that card; the rules'
// fallback guess for a name they do not know (a service on the path) gives way to a different
// answer. "note" makes no card: the box stays out of the run, as today.
export function aiSuggestions(elements: readonly CanvasElement[], answers: ReadonlyMap<string, LabelAnswer>, rules: readonly Suggestion[]): Suggestion[] {
  const { boxes } = labelItems(elements);
  const s = scene(elements);
  const ruled = new Map(rules.flatMap((r) => (r.kind === "node" ? [[r.elementId, r] as const] : [])));
  const out: Suggestion[] = [];
  for (const [key, ids] of boxes) {
    const a = answers.get(key);
    if (!a || a.type === "note") continue;
    for (const id of ids) {
      const rule = ruled.get(id);
      if (rule && (rule.type !== "app_server" || rule.type === a.type)) continue;
      out.push({ kind: "node", elementId: id, type: a.type, profile: "generic", label: s.textOf.get(id) ?? a.label, why: a.reason, source: "ai" });
    }
  }
  return out;
}

// The rules' cards with the model's merged in: an AI card replaces the fallback guess on its box until
// the learner says no to it (its key in `rejected`), and then the rules' guess comes back, so a wrong
// answer costs one tap and never hides a right card.
export function withAi(rules: readonly Suggestion[], ai: readonly Suggestion[], rejected: ReadonlySet<string> = new Set()): Suggestion[] {
  const live = ai.filter((x) => !rejected.has(keyOf(x)));
  const replaced = new Set(live.map((x) => (x as { elementId: string }).elementId));
  return [...rules.filter((r) => !(r.kind === "node" && replaced.has(r.elementId))), ...live];
}

// ---- asking, with a cache --------------------------------------------------------------------------

type Store = Pick<Storage, "getItem" | "setItem">;
export const CACHE_KEY = "board:ai-labels";
export const CACHE_MAX = 300;

export function readCache(store: Store | null): Map<string, LabelAnswer> {
  try {
    const v = JSON.parse(store?.getItem(CACHE_KEY) ?? "{}");
    return new Map(Object.entries(v && typeof v === "object" ? v : {}).flatMap(([k, a]) => (LabelAnswer.safeParse(a).success ? [[k, a as LabelAnswer]] : [])));
  } catch {
    return new Map();
  }
}

// What the page needs: send a request, read the cache, keep memory between boards. `post` returns
// the reply or null; any refusal or failure is null and turns the reader off until the page reloads,
// so a capped or locked-out learner sends nothing more.
export type LabelReader = { answers: Map<string, LabelAnswer>; off: boolean; read: (elements: readonly CanvasElement[]) => Promise<Map<string, LabelAnswer>> };

export function labelReader(post: (body: LabelRequest) => Promise<unknown>, store: Store | null): LabelReader {
  // A label the model left out is not asked about again on this page.
  const tried = new Set<string>();
  // Labels whose call is still running: a read while one is out waits for it instead of asking again
  // (GH-99 review), so an edit during a slow reply costs nothing.
  const pending = new Map<string, Promise<void>>();

  async function ask(items: LabelRequest["items"]) {
    let reply: LabelReply | null = null;
    try {
      const parsed = LabelReply.safeParse(await post({ items }));
      reply = parsed.success ? parsed.data : null;
    } catch {
      reply = null;
    }
    const asked = new Set(items.map((i) => norm(i.label)));
    for (const k of asked) tried.add(k);
    if (!reply) {
      r.off = true;
      return;
    }
    for (const a of reply.answers) if (asked.has(norm(a.label))) r.answers.set(norm(a.label), a);
    try {
      store?.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries([...r.answers].slice(-CACHE_MAX))));
    } catch {
      // A full or blocked store only loses the cache across reloads.
    }
  }

  const r: LabelReader = {
    answers: readCache(store),
    off: false,
    async read(elements) {
      const keys = labelItems(elements).items.map((i) => ({ i, k: norm(i.label) }));
      const fresh = r.off ? [] : keys.filter(({ k }) => !r.answers.has(k) && !tried.has(k) && !pending.has(k));
      if (fresh.length) {
        const call = ask(fresh.map(({ i }) => i)).finally(() => {
          for (const { k } of fresh) pending.delete(k);
        });
        for (const { k } of fresh) pending.set(k, call);
      }
      await Promise.all(new Set(keys.flatMap(({ k }) => (pending.has(k) ? [pending.get(k)!] : []))));
      return r.answers;
    },
  };
  return r;
}

// The browser's post: JSON to /api/labels, null on any status but 200.
export const postLabels = async (body: LabelRequest): Promise<unknown> => {
  const res = await fetch("/api/labels", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return res.ok ? res.json() : null;
};

// One reader per page, so its memory outlives a board switch.
let shared: LabelReader | undefined;
export const sharedLabelReader = (): LabelReader => (shared ??= labelReader(postLabels, typeof window === "undefined" ? null : window.localStorage));
