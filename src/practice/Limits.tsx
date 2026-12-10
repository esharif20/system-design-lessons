// Every format says plainly what the simulator leaves out of this problem.
import type { Terms } from "@/src/explainer/parse";
import { Prose } from "./Prose";

export function Limits({ limits, terms }: { limits: string[]; terms: Terms }) {
  if (!limits.length) return null;
  return (
    <section aria-labelledby="limits-title" className="rounded-[10px] border border-dashed border-grid-major bg-paper p-4 sm:p-5">
      <h2 id="limits-title" className="t-title">What this simulator can&rsquo;t show</h2>
      <ul className="t-ui mt-2 grid list-disc gap-2 ps-5">
        {limits.map((md) => <li key={md}><Prose md={md} terms={terms} /></li>)}
      </ul>
    </section>
  );
}
