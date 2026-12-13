"use client";
// The brief's load, drawn with the scene kit: a crowd sending the scenario's own request rate to an
// API that is still "to be designed". The numbers come from the first test case at its busiest moment,
// never from here.
import { useMemo } from "react";
import "@/src/scene/scene.css";
import { Scene } from "@/src/scene/Scene";
import type { Entity, Link, Op, View } from "@/src/scene/types";
import { useReducedMotion } from "./useReducedMotion";
import { peakOf } from "@/src/slices/patch";
import type { ScenarioView } from "./view";

const ENTITIES: Entity[] = [
  { id: "users", kind: "crowd", at: [0, 2], label: "Users" },
  { id: "api", kind: "app_server", at: [8, 2], label: "Your design", tone: "compute" },
];
const LINKS: Link[] = [{ id: "calls", from: "users", to: "api", ops: ["read", "write"] }];

const group = new Intl.NumberFormat("en-GB");

export function loadView(scenario: Pick<ScenarioView, "testCases">): { view: View; rps: number; quietRps: number } {
  const quietRps = scenario.testCases[0].load.rps;
  const tc = peakOf(scenario.testCases[0]);
  const rps = tc.load.rps;
  const flows = tc.load.operations
    .map((o) => ({ link: "calls", op: (o.kind === "write" ? "write" : "read") as Op, perSecond: rps * o.share }))
    // One packet stream per kind, so a scenario with several reads still draws one read stream.
    .reduce<{ link: string; op: Op; perSecond: number }[]>((acc, f) => {
      const hit = acc.find((a) => a.op === f.op);
      if (hit) hit.perSecond += f.perSecond;
      else acc.push({ ...f });
      return acc;
    }, []);
  const view: View = {
    show: ["users", "api"],
    ghost: ["api"],
    links: { calls: "active" },
    flows,
    util: {},
    flags: [],
    held: {},
    tags: { users: `${group.format(Math.round(rps))} requests/s` },
  };
  return { view, rps, quietRps };
}

// A scenario graded by model has no load to simulate (ADR 0009): show what there is to store.
function DomainSketch({ domain }: { domain: NonNullable<ScenarioView["domain"]> }) {
  const name = (id: string) => domain.entities.find((e) => e.id === id)?.label ?? id;
  return (
    <figure className="paper-grid m-0 flex min-w-0 flex-col justify-center gap-4 rounded-[10px] p-4">
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3 @4xl:grid-cols-3">
        {domain.entities.map((e) => (
          <li key={e.id} className="rounded-lg border border-ink bg-paper px-3 py-2 @7xl:px-5 @7xl:py-4">
            <span className="t-label block @7xl:text-xl">{e.label}</span>
            <span className="t-caption @7xl:text-base">about <span className="num">{group.format(e.count)}</span></span>
          </li>
        ))}
      </ul>
      <ul className="t-ui grid gap-1 @7xl:gap-2 @7xl:text-lg">
        {domain.relationships.map((r) => <li key={r.id}>{r.label ?? `${name(r.from)} to ${name(r.to)}`}</li>)}
      </ul>
      <figcaption className="t-caption">What this design has to store. Sizes are examples of ours.</figcaption>
    </figure>
  );
}

export function LoadScene({ scenario }: { scenario: ScenarioView }) {
  if (scenario.testCases.length === 0) return scenario.domain ? <DomainSketch domain={scenario.domain} /> : null;
  return <LoadStage scenario={scenario} />;
}

function LoadStage({ scenario }: { scenario: ScenarioView }) {
  const reduced = useReducedMotion();
  const { view, rps, quietRps } = useMemo(() => loadView(scenario), [scenario]);
  return (
    <figure className="m-0 flex min-h-0 min-w-0 flex-col">
      {/* Beside the task (a wide pane) the stage takes the pane's height; stacked, it grows with the screen. */}
      <div className="relative h-[200px] overflow-hidden rounded-[10px] bg-paper sm:h-[240px] lg:h-[min(40dvh,26rem)] @4xl:h-auto @4xl:min-h-[320px] @4xl:flex-1">
        <Scene entities={ENTITIES} links={LINKS} view={view} focus={view.show} reduced={reduced} paused={false} replay={0} maxPackets={24} label={`The load to design for: about ${group.format(Math.round(rps))} requests a second from users, to your design`} />
      </div>
      <figcaption className="t-caption px-1 pt-2">The peak load from the brief.{rps > quietRps && <> The rest of the time it is about <span className="num">{group.format(Math.round(quietRps))}</span> requests a second.</>} The dashed box is yours to design.</figcaption>
    </figure>
  );
}
