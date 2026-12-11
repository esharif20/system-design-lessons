"use client";
import { useCallback, useMemo, useState } from "react";
import { save } from "@/src/scenario/persist";
import type { Facts, Stage } from "./stages";
import { clearProgress, readProgress, saveProgress, type Progress } from "./progress";
import { dismissTour } from "./storage";

export type Tour = { on: boolean; stage: Stage; base?: Facts; go: (stage: Stage, base?: Facts) => void; end: () => void };

// The stage the learner is on. Each change is saved, so a reload resumes it; a tour with nothing saved
// starts on a clean board.
export function useTour(guided: boolean, boardId: string): Tour {
  const [on, setOn] = useState(guided);
  const [at, setAt] = useState<Progress>(() => {
    const saved = guided ? readProgress(window.localStorage) : null;
    if (guided && !saved) save(window.localStorage, boardId, { elements: [] });
    return saved ?? { stage: "parts" };
  });
  const go = useCallback((stage: Stage, base?: Facts) => {
    const next = { stage, base: base ?? at.base };
    saveProgress(window.localStorage, next);
    setAt(next);
  }, [at.base]);
  const end = useCallback(() => {
    dismissTour();
    clearProgress(window.localStorage);
    setOn(false);
    // A reload after the tour opens plain build mode.
    const url = new URL(window.location.href);
    url.searchParams.delete("guided");
    window.history.replaceState(window.history.state, "", url);
  }, []);
  return useMemo(() => ({ on, stage: at.stage, base: at.base, go, end }), [on, at, go, end]);
}
