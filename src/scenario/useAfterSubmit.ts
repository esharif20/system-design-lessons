"use client";
import type { PublicReference } from "@/src/content/public";
import { useEffect, useRef, useState } from "react";
import { SIM_LIMITS, type CompareResult, type DesignGraph, type GradeResponse, type SimResult } from "@/src/contracts";
import type { ScenarioApi } from "./api";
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
  graphRef.current = graph;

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
          const so = { runs: 20, maxRequests: 4000 };
          // The numbers are medians over runs with prices and speeds drawn from their ranges, which skew
          // high, so a design that meets a check can miss it there. Whether it met its checks is read
          // from the run the grade uses (src/review/codeGrade.ts).
          const runOf = async (graph: DesignGraph): Promise<SimResult> => {
            const judged = await sim.current!.run<SimResult>({ kind: "simulate", graph, testCase: tc, opts: { seed: tc.seed, maxRequests: SIM_LIMITS.server.maxRequests } });
            const spread = await sim.current!.run<SimResult>({ kind: "monte_carlo", graph, testCase: tc, opts: so });
            return { ...spread, invariants: judged.invariants };
          };
          const mine = await runOf(graphRef.current);
          const refResults: Record<string, SimResult> = {};
          for (const r of references) refResults[r.id] = await runOf(r.graph);
          const compare = await sim.current!.run<CompareResult>({ kind: "compare", graph: [{ id: "mine", graph: graphRef.current }, ...references.map((r) => ({ id: r.id, graph: r.graph }))], testCase: tc, opts: { runs: 20 } });
          set({ mine, refResults, compare });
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
