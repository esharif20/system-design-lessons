"use client";
import { useSyncExternalStore } from "react";

const q = "(prefers-reduced-motion: reduce)";
const mq = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(q) : null);
const subscribe = (cb: () => void) => {
  const m = mq();
  m?.addEventListener("change", cb);
  return () => m?.removeEventListener("change", cb);
};
export const useReducedMotion = () => useSyncExternalStore(subscribe, () => mq()?.matches ?? false, () => false);
