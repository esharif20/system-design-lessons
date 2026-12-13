"use client";
import type { PublicReference } from "@/src/content/public";
import { useEffect, useRef, useState } from "react";
import type { CompareResult, DesignGraph, GradeResponse, SimResult } from "@/src/contracts";
import type { ScenarioApi } from "./api";
import { gradedRun } from "./judgedRun";
import { createSimClient, type SimClient } from "./simClient";
import type { ScenarioView } from "./view";

type Ref = PublicReference; // no PDF pages in the browser (src/content/public.ts)
export type After = {
  refs: Ref[] | null;
  mine: SimResult | null;
  refResults: Record<string, SimResult>;
  compare: CompareResult | null;
  grade: GradeResponse | null;
  error: unknown;
};

// Everything that only exists after submit: the named references, their runs against yours, and the grade.
export function useAfterSubmit(opts: { api: ScenarioApi; scenario: ScenarioView; sessionId: string | null; graph: DesignGraph; submitted: boolean }): After {
  const { api, scenario, sessionId, graph, submitted } = opts;
  const [state, setState] = useState<After>({ refs: null, mine: null, refResults: {}, compare: null, grade: null, error: null });
  const sim = useRef<SimClient | null>(null);
  const graphRef = useRef(graph);
  // Declared before the effect that reads it, so a submit in the same render runs the board as it stands.
  useEffect(() => { graphRef.current = graph; }, [graph]);

  useEffect(() => {
    if (!submitted) return;
    let live = true;
    sim.current = createSimClient(() => new Worker(new URL("../sim/worker.ts", import.meta.url), { type: "module" }));
    const set = (p: Partial<After>) => live && setState((s) => ({ ...s, ...p }));
    (async () => {
      try {
        const { references } = await api.reveal(scenario.id, sessionId ?? undefined);
        set({ refs: references });
        // A data-model scenario has no test case to run (ADR 0009): its results are counts, worked
        // out on the page from the references and the grade, so it skips straight to grading.
        const tc = scenario.testCases[0];
        if (tc) {
          // One graded run each, shown as it arrives. The middle of many varied runs read above limits the
          // references meet. Only the share of wins below needs those.
          set({ mine: await gradedRun(sim.current!, graphRef.current, tc) });
          const refResults: Record<string, SimResult> = {};
          for (const r of references) {
            refResults[r.id] = await gradedRun(sim.current!, r.graph, tc);
            set({ refResults: { ...refResults } });
          }
          const compare = await sim.current!.run<CompareResult>({ kind: "compare", graph: [{ id: "mine", graph: graphRef.current }, ...references.map((r) => ({ id: r.id, graph: r.graph }))], testCase: tc, opts: { runs: 20 } });
          set({ compare });
        }
      } catch (e) {
        set({ error: e });
      }
      if (!sessionId) return; // grading needs a signed-in session
      try {
        set({ grade: await api.grade(sessionId) });
      } catch (e) {
        set({ error: e });
      }
    })();
    return () => { live = false; sim.current?.dispose(); };
  }, [submitted, sessionId, api, scenario]);

  return state;
}
