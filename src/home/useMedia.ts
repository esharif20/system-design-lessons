"use client";

import { useSyncExternalStore } from "react";

// A media query as a boolean. The server snapshot is false, so markup hydrates without a mismatch.
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
