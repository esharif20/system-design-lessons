// GH-122: how the run treats the selected box or arrow. BoxRunNotes holds the profile card (what it
// stands for, its time, how much it works on at once, its cost) and adds where the time comes from and
// what is left for the review.
import Link from "next/link";
import type { ReactNode } from "react";
import type { GraphEdge, GraphNode } from "@/src/contracts/graph";
import type { ComponentType } from "@/src/contracts/components";
import { profileName } from "@/src/scenario/componentMeta";
import { getProfile, PROTOCOL_RTT_MS } from "@/src/sim/catalogue";
import { num, parseSource, range } from "@/src/workings/facts";
import { ProfileCard } from "@/src/workings/ProfileCard";
import { SourceLink } from "@/src/workings/SourceLink";
import { LEFT_FOR_REVIEW, PROTOCOL_NAME, timedRows, waiting } from "./words";

const LINK = "text-accent underline underline-offset-2 hover:text-accent-hover";
const N = ({ children }: { children: ReactNode }) => <span className="num">{children}</span>;

function Notes({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group mt-5 border-t border-grid-major pt-2" data-run-notes>
      <summary className="t-label flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="inline-block text-muted transition-transform duration-150 group-open:rotate-90 motion-reduce:transition-none">›</span>
        {title}
      </summary>
      {children}
    </details>
  );
}

const Item = ({ term, children }: { term: string; children: ReactNode }) => (
  <div className="grid gap-0.5 border-t border-grid-fine py-2.5">
    <dt className="t-caption">{term}</dt>
    <dd className="t-ui">{children}</dd>
  </div>
);

function TimeFrom({ node }: { node: GraphNode }) {
  if (node.params.serviceMs !== undefined) return <>The time set on this box, not a product&apos;s figure.</>;
  if (node.profile === "generic") return <>A round number for teaching. It stands for no product.</>;
  const rows = timedRows(node);
  const all = <Link href="/accuracy" className={LINK}>{rows.length ? "See every measurement" : "See what we have measured"}</Link>;
  if (!rows.length) return <>Worked out from published figures. We haven&apos;t timed {profileName(node.profile)} ourselves. {all}</>;
  return (
    <>
      The run uses a time worked out from published figures. We also measured it on real software:
      <span className="my-1 grid gap-0.5">
        {rows.map((r) => <span key={r.metric} className="block">{r.metric.charAt(0).toUpperCase() + r.metric.slice(1)}: <N>{num(r.measured)} {r.unit}</N>, against <N>{num(r.simulated)} {r.unit}</N> in the run</span>)}
      </span>
      {all}
    </>
  );
}

// `review`: the problem's own reason this box is for the review, only once its references are shown.
export function BoxRunNotes({ node, review, open }: { node: GraphNode; review?: string; open?: boolean }) {
  const title = "How the run treats this box";
  if (node.type === "client") {
    return (
      <Notes title={title} open={open}>
        <p className="t-ui pb-2">The run starts here. It sends requests at random moments, at the rate the problem sets. It costs nothing. Its arrow adds the same short network trip as any other; the real trip across the internet, often tens of milliseconds, is left out.</p>
      </Notes>
    );
  }
  return (
    <Notes title={title} open={open}>
      <div className="[&>section]:mt-1 [&>section]:border-t-0 [&>section]:pt-0"><ProfileCard node={node} /></div>
      <dl>
        <Item term="Where the time comes from"><TimeFrom node={node} /></Item>
        <Item term="How much it varies">{getProfile(node.type, node.profile).serviceCv === 1
          ? "A lot. Each request's time is drawn at random around the typical one: most are quicker, and about 1 in 20 takes over three times as long. Any range above is how far off the typical time itself may be."
          : "A little. Each answer's time is drawn at random around the typical one, usually within a third of it. Any range above is how far off the typical time itself may be."}</Item>
        <Item term="Checked by the run">{review ? "Its speed, how busy it gets and its cost. Every check passes without it." : "Its speed, how busy it gets and its cost."}</Item>
        <Item term="Left for the review">{review ?? LEFT_FOR_REVIEW[node.type]}</Item>
      </dl>
    </Notes>
  );
}

type End = { type: ComponentType; label: string };

// `from` and `to`: the boxes at each end. Without them it cannot tell whether a queue holds the work.
export function ArrowRunNotes({ edge, from, to, open = true }: { edge: GraphEdge; from?: End; to?: End; open?: boolean }) {
  const wait = waiting(edge, from, to);
  const trip = PROTOCOL_RTT_MS[edge.protocol];
  return (
    <Notes title="What this arrow does in the run" open={open}>
      <dl>
        <Item term="Does the caller wait?">
          <span className={wait.lost ? "block border-s-2 border-bad ps-3" : undefined}>{wait.text}</span>
        </Item>
        <Item term="Time on the network">
          {trip.typical === 0 ? "None: both ends are in the same process." : (
            <>Adds <N>{num(trip.typical)} ms</N> there and back, typically (<N>{range(trip)} ms</N>). {PROTOCOL_NAME[edge.protocol]}. <span className="t-caption"><SourceLink source={parseSource(trip.source)} note={false} /></span></>
          )}
        </Item>
      </dl>
    </Notes>
  );
}
