"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export type PinStep = { n: number; title: string; body: string; fragment: ReactNode };

// Desktop: the section is pinned while its height is scrolled through; the active step follows the
// scroll position (sentinels + IntersectionObserver, no scroll listener). Tablet and phone: one card per
// step with its fragment under the words, no pin.
export function HowPin({ steps }: { steps: PinStep[] }) {
  const [active, setActive] = useState(0);
  const sentinels = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "0px 0px -99% 0px" }, // the top line of the viewport
    );
    sentinels.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <>
      <div className="hiw-track" style={{ "--steps": steps.length } as React.CSSProperties}>
        <div className="hiw-pin">
          <ol className="hiw-words">
            {steps.map((s, i) => (
              <li key={s.n} data-active={i === active || undefined} data-past={i < active || undefined}>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
          <div className="hiw-shots" aria-hidden="true">
            {steps.map((s, i) => (
              <div key={s.n} className="hiw-shot" data-active={i === active || undefined}>{s.fragment}</div>
            ))}
          </div>
        </div>
        <div className="hiw-sentinels" aria-hidden="true">
          {steps.map((s, i) => <div key={s.n} data-i={i} ref={(el) => { sentinels.current[i] = el; }} />)}
        </div>
      </div>
      <ol className="hiw-cards">
        {steps.map((s) => (
          <li key={s.n}>
            <h3>{s.title}</h3>
            <p>{s.body}</p>
            <div aria-hidden="true">{s.fragment}</div>
          </li>
        ))}
      </ol>
    </>
  );
}
