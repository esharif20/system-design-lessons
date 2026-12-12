// The guided first run's own round (GH-115): the URL shortener cut down to the five boxes the tour
// teaches. The full problem counts clicks too, and this board has nowhere to count them. It is made
// from the authored files, so the settings and the two checks it keeps stay in step with them. GH-117
// rebuilds the tour on the full design.
import type { ScenarioHidden, ScenarioPublic } from "@/src/contracts";

const BUDGET = 1300;
const CREATES = 0.01;
const DROPPED = new Set(["f_count", "f_batch", "f_alias", "f_expiry", "f_create_speed"]);
const CHECKS = new Set(["redirect_p99", "errors"]);

export function tourRound(pub: ScenarioPublic, hidden: ScenarioHidden): { pub: ScenarioPublic; hidden: ScenarioHidden } {
  const simple = pub.referenceSolutions.find((r) => r.id === "count-inline")!;
  return {
    pub: {
      ...pub,
      briefMd: "A short link in a widely shared post is being clicked far faster than anything we have served before. Design how we create short links and redirect people who click them, so that redirects stay fast.",
      contextMd: "- The operations: **redirect** a short code to its long address, and **create** a new short link.\n- Counting the clicks is left for the full problem.",
      simScale: { ...pub.simScale!, noteMd: "The run is one cell, a tenth of the peak: 40,000 requests a second. Size your boxes for that cell." },
      levels: { ...pub.levels!, mid: { ...pub.levels!.mid, useCases: ["Redirect a click", "Create a short link"], costCapUsd: BUDGET } },
      testCases: pub.testCases.map((tc) => ({
        ...tc,
        load: { ...tc.load, operations: tc.load.operations.filter((o) => o.name !== "click_event").map((o) => ({ ...o, share: o.name === "create" ? CREATES : 1 - CREATES })) },
        invariants: [...tc.invariants.filter((i) => CHECKS.has(i.id)), { id: "budget", kind: "monthly_cost_below" as const, usd: BUDGET }],
      })),
      referenceSolutions: [
        {
          ...simple,
          title: "Cache the hot links",
          whyMd: "A short link's target never changes, and a few links take most clicks, so a cache answers nearly every redirect. The database sees creates and the occasional miss.",
          graph: {
            ...simple.graph,
            nodes: simple.graph.nodes.map((n) => (n.id === "db" ? { ...n, label: "Links" } : n)),
            edges: simple.graph.edges.map((e) => (e.ops ? { ...e, ops: e.ops.filter((o) => o !== "click_event") } : e)),
          },
        },
      ],
      reviewOnly: undefined,
    },
    hidden: {
      ...hidden,
      facts: hidden.facts.filter((f) => !DROPPED.has(f.id)).map((f) => (f.id === "f_cost" ? { ...f, answer: `The cell you run must cost under $${BUDGET.toLocaleString("en-GB")} a month.` } : f)),
    },
  };
}
