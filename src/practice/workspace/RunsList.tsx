// The Runs tab: this session's runs, newest first, each with what changed since the one before.
import { ms } from "@/src/scenario/runs";
import { changeSince, type RunRecord } from "./sessionRuns";

export function RunsList({ runs }: { runs: readonly RunRecord[] }) {
  if (!runs.length) return <p className="t-ui text-muted">No runs yet this session. Each run is listed here with what changed since the one before.</p>;
  const newest = [...runs].reverse();
  return (
    <ol className="grid" aria-label="This session’s runs">
      {newest.map((r) => {
        const before = runs.find((x) => x.n === r.n - 1);
        const change = changeSince(before, r);
        return (
          <li key={r.n} className="grid gap-0.5 border-b border-grid-major py-3 first:pt-0 last:border-b-0">
            <p className="flex items-baseline justify-between gap-3">
              <span className="t-ui font-medium">Run <span className="num">{r.n}</span>{r.title ? <span className="font-normal text-muted"> · {r.title}</span> : null}</span>
              <span className={`t-ui shrink-0 font-semibold ${r.passed ? "text-good" : "text-bad"}`}>{r.passed ? "Passed" : `${r.met} of ${r.total}`}</span>
            </p>
            <p className="t-caption">
              {r.p99Ms !== undefined && <>p99 <span className="num text-ink">{ms(r.p99Ms)}</span></>}
              {r.bottleneck && <> · busiest {r.bottleneck}</>}
            </p>
            {change && <p className="t-caption text-ink">{change}</p>}
          </li>
        );
      })}
    </ol>
  );
}
