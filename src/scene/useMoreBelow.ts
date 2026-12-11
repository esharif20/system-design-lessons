"use client";
// Marks a scrolling pane with data-more while some of it sits below the fold, so CSS can fade its
// foot; at the end of the content, or when it all fits, the mark goes and nothing is faded.
import { useCallback, useRef } from "react";

export function useMoreBelow<T extends HTMLElement>() {
  const stop = useRef<() => void>(() => {});
  // A callback ref: the pane may mount after the lesson does (the phone tree opens later).
  return useCallback((el: T | null) => {
    stop.current();
    if (!el) return;
    const check = () => el.toggleAttribute("data-more", el.scrollHeight - el.clientHeight - el.scrollTop > 4);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    ro?.observe(el);
    if (el.firstElementChild) ro?.observe(el.firstElementChild); // content growing inside a fixed pane
    el.addEventListener("scroll", check, { passive: true });
    check();
    stop.current = () => {
      ro?.disconnect();
      el.removeEventListener("scroll", check);
    };
  }, []);
}
