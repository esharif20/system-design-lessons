"use client";
import { useCallback, useSyncExternalStore } from "react";

// The Run for real dialog (src/practice/lab/DesignRun.tsx) as the tour sees it: whether it is open, its
// verdict once the run is done, and whether something fails or surges in the case it plays.
export type Replay = { dialog: HTMLElement; head: string | null; event: boolean } | null;
const dialogOf = () => [...document.querySelectorAll<HTMLElement>("dialog[open]")].find((d) => d.querySelector("[data-design-run]")) ?? null;
const headOf = (d: HTMLElement) => d.querySelector("[data-verdict] p")?.textContent ?? "";

export function useReplay(on: boolean): Replay {
  const watch = useCallback((fn: () => void) => {
    if (!on) return () => {};
    const seen = new MutationObserver(fn);
    seen.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open", "data-verdict"] });
    return () => seen.disconnect();
  }, [on]);
  // A string, so nothing renders again until one of these changes.
  const now = useSyncExternalStore(watch, () => {
    const d = on ? dialogOf() : null;
    return d ? `open|${headOf(d)}|${d.querySelector("[data-event]") ? "event" : ""}` : "";
  }, () => "");
  const dialog = now ? dialogOf() : null;
  if (!dialog) return null;
  const [, head, event] = now.split("|");
  return { dialog, head: head || null, event: event === "event" };
}
