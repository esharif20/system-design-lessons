// GH-97: the choice ledger. Each A-or-B choice is kept with the number it was made at, in the
// browser for now (no schema change), one entry per pair, keyed by the slice's base id. A later
// variant reads it back and asks whether the choice still holds at its own number.
import type { Level } from "@/src/contracts";
import type { Flip, Winner } from "./sweep";

export type Choice = {
  pairId: string;
  choice: "a" | "b";
  predicted: "a" | "b";
  winner: Winner;
  flip: Flip;
  valueAtChoice?: number; // the swept number in the variant played, e.g. saves a second
  unit?: string;
  seed: number;
  level: Level;
  at: string; // ISO time
};
type Store = Pick<Storage, "getItem" | "setItem">;

export const ledgerKey = (sliceBase: string) => `slice-ledger:${sliceBase}`;

export function readLedger(store: Store, sliceBase: string): Record<string, Choice> {
  try {
    const v = JSON.parse(store.getItem(ledgerKey(sliceBase)) ?? "{}");
    return v && typeof v === "object" ? (v as Record<string, Choice>) : {};
  } catch {
    return {};
  }
}
export function recordChoice(store: Store, sliceBase: string, c: Choice): Record<string, Choice> {
  const next = { ...readLedger(store, sliceBase), [c.pairId]: c };
  try {
    store.setItem(ledgerKey(sliceBase), JSON.stringify(next));
  } catch {
    // A full or blocked store only loses the ledger.
  }
  return next;
}

// What the card says before a later run: the last choice, and whether this variant's number is on
// the other side of that choice's flip point.
export function recheck(c: Choice, nowValue: number | undefined, seed: number): string | null {
  if (c.seed === seed) return null;
  const pick = c.choice.toUpperCase();
  const was = c.valueAtChoice !== undefined && c.unit ? ` at ${c.valueAtChoice.toLocaleString("en-GB")} ${c.unit}` : "";
  if (!c.flip || nowValue === undefined || c.valueAtChoice === undefined || !c.unit) return `Last time you chose ${pick}${was}. Does it hold here?`;
  const side = (v: number) => (v > c.flip!.above ? c.flip!.winner : c.flip!.winner === "a" ? "b" : "a");
  const crossed = side(nowValue) !== side(c.valueAtChoice);
  return `Last time you chose ${pick}${was}. This variant runs at ${nowValue.toLocaleString("en-GB")} ${c.unit}, ${crossed ? "across" : "on the same side of"} the flip point at ${c.flip.above.toLocaleString("en-GB")}. Does your choice hold?`;
}
