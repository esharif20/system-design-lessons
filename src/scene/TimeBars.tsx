// A small figure under the stage: rows of bars along one shared time (or cost) axis, for what the
// iso stage cannot show: how a wait splits up, which call the reply waits for, where the cost goes.
// A step authors it as `timeline`; values are metric names, like everything else in a step.
import { fill } from "./bind";
import type { Metrics, TimelineSpec } from "./types";
import "./timebars.css";

export type BoundRow = { label: string; total: number; segs: { text: string; value: number; tone: string }[] };

export function bindTimeline(t: TimelineSpec, m: Metrics): { rows: BoundRow[]; longest: number; slowest: number } {
  const num = (v: number | string) => {
    if (typeof v === "number") return v;
    if (!(v in m)) throw new Error(`scene metric "${v}" is not defined`);
    return m[v];
  };
  const rows = t.rows
    .filter((r) => !r.when || num(r.when) >= 1)
    .map((r) => {
      const segs = r.segs.map((s) => ({ text: fill(s.text, m), value: num(s.value), tone: s.tone }));
      return { label: fill(r.label, m), total: segs.reduce((n, s) => n + s.value, 0), segs };
    });
  const slowest = Math.max(0, ...rows.map((r) => r.total));
  return { rows, longest: t.scale === undefined ? slowest : num(t.scale), slowest };
}

// The narrowest phone track in px and the width of one 11px character, both rounded against us.
const PHONE_TRACK = 240;
const CHAR = 6.2;

// True when some word is wider than its segment on a phone. Words are never split, so such a row
// names its segments in a key under the bar instead.
export function needsKey(row: BoundRow, longest: number): boolean {
  return row.segs.some((s) => {
    const room = (s.value / longest) * PHONE_TRACK - 6;
    return s.text.split(/\s+/).some((w) => w.length * CHAR > room);
  });
}

export function TimeBars({ spec, metrics }: { spec?: TimelineSpec; metrics: Metrics }) {
  if (!spec) return null;
  const { rows, longest, slowest } = bindTimeline(spec, metrics);
  return (
    <figure className="scn-time" data-barrier={spec.barrier ? true : undefined} style={{ "--at": `${(slowest / longest) * 100}%` } as React.CSSProperties}>
      <figcaption>{fill(spec.title, metrics)}</figcaption>
      <ul>
        {rows.map((r, k) => {
          const keyed = needsKey(r, longest);
          return (
          <li key={k} data-keyed={keyed || undefined}>
            <span className="scn-time-label">{r.label}</span>
            <span className="scn-time-track">
              <span className="scn-time-bar" style={{ width: `${(r.total / longest) * 100}%` }}>
                {r.segs.map((s, i) => (
                  <span key={i} className="scn-time-seg" data-tone={s.tone} style={{ flexGrow: s.value }} title={s.text}>{s.text}</span>
                ))}
              </span>
            </span>
            {keyed && (
              // The bar's own text stays for screen readers, so the key is for the eye only.
              <span className="scn-time-key" aria-hidden="true">
                {r.segs.map((s, i) => <span key={i}><i data-tone={s.tone} />{s.text}</span>)}
              </span>
            )}
          </li>
          );
        })}
      </ul>
      {spec.barrier && <p className="scn-time-barrier">┆ {fill(spec.barrier, metrics)}</p>}
    </figure>
  );
}
