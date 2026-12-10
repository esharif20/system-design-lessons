"use client";

import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import MagicBento from "@/src/ui/bits/MagicBento";

export type PinStep = { n: number; title: string; body: string; fragment: ReactNode };

const PIN_MEDIA = "(min-width: 1024px) and (prefers-reduced-motion: no-preference)";

// Desktop with motion: the stage sticks while the track scrolls past, and one smoothed GSAP scrub turns
// the scroll into a step and that step's progress. Writes go straight to CSS variables and data
// attributes, so scrolling re-renders nothing and only opacity, transforms and a stroke offset change.
// Step 1 is always shown complete, so the stage is never an empty frame before the scroll reaches it.
// Tablet, phone and reduced motion: one card per step, each fragment shown complete, no pin.
export function HowPin({ steps }: { steps: PinStep[] }) {
  const track = useRef<HTMLDivElement>(null);
  const toStep = useRef<(i: number) => void>(() => {});

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    gsap.registerPlugin(ScrollTrigger);
    // the sticky header the pin sits under; read, because it grows with the root size on large screens
    const nav = () => document.querySelector("header")?.offsetHeight ?? 0;
    const mm = gsap.matchMedia();
    mm.add(PIN_MEDIA, () => {
      const pin = el.querySelector<HTMLElement>(".hiw-pin")!;
      const shots = [...el.querySelectorAll<HTMLElement>(".hiw-shot")];
      const words = [...el.querySelectorAll<HTMLElement>(".hiw-words li")];
      const bodies = [...el.querySelectorAll<HTMLElement>(".hiw-body")];
      const n = shots.length;
      const geo = { pre: 0, row: 0 };
      const measure = () => {
        geo.pre = Math.max(1, window.innerHeight * 0.75 - nav());
        geo.row = (el.offsetHeight - pin.offsetHeight) / n;
        return geo.pre + geo.row * n;
      };
      const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
      let active = -1;
      const proxy = { y: 0 };
      const write = () => {
        const y = proxy.y - geo.pre; // 0 when the stage pins
        const i = Math.min(n - 1, Math.max(0, Math.floor(y / geo.row)));
        el.style.setProperty("--prog", String(clamp01((y + geo.row * 0.5) / (geo.row * n))));
        shots.forEach((s, j) => {
          const p = j === 0 ? 1 : (y - j * geo.row) / (geo.row * 0.85);
          s.style.setProperty("--p", clamp01(p).toFixed(3));
        });
        if (i === active) return;
        active = i;
        for (const list of [words, bodies, shots]) list.forEach((x, j) => {
          x.toggleAttribute("data-active", j === i);
          x.toggleAttribute("data-past", j < i);
        });
      };
      const tween = gsap.to(proxy, {
        y: measure,
        ease: "none",
        onUpdate: write,
        scrollTrigger: {
          trigger: el,
          start: "top 75%",
          end: () => `bottom ${nav() + pin.offsetHeight}px`,
          scrub: 0.5,
          invalidateOnRefresh: true,
          onRefresh: () => { measure(); write(); },
        },
      });
      // Clicking a step scrolls to the middle of its row; the scrub smoothing carries the rest.
      toStep.current = (i) => {
        const st = tween.scrollTrigger!;
        window.scrollTo({ top: st.start + geo.pre + geo.row * (i + 0.5), behavior: "smooth" });
      };
      measure();
      write();
      return () => {
        toStep.current = () => {};
        el.style.removeProperty("--prog");
        shots.forEach((s) => s.style.removeProperty("--p"));
      };
    });
    return () => mm.revert();
  }, []);

  return (
    <>
      <div ref={track} className="hiw-track" style={{ "--steps": steps.length } as CSSProperties}>
        <div className="hiw-pin">
          <div className="hiw-side">
            <ol className="hiw-words">
              {steps.map((s, i) => (
                <li key={s.n} data-active={i === 0 || undefined}>
                  <button type="button" onClick={() => toStep.current(i)}>
                    <span className="hiw-n num">{String(s.n).padStart(2, "0")}</span>
                    <span className="hiw-t">{s.title}</span>
                  </button>
                </li>
              ))}
            </ol>
            <div className="hiw-bodies">
              {steps.map((s, i) => <p key={s.n} className="hiw-body" data-active={i === 0 || undefined}>{s.body}</p>)}
            </div>
          </div>
          <MagicBento
            className="hiw-stage"
            theme="light"
            columns={1}
            rowHeight={320}
            radius={14}
            glowColor="#004add"
            spotlightRadius={360}
            intro={false}
            clickEffect={false}
            textAutoHide={false}
            items={[{
              id: "stage",
              content: (
                <div className="hiw-shots" aria-hidden="true">
                  {steps.map((s, i) => (
                    <div key={s.n} className="hiw-shot" data-active={i === 0 || undefined} style={i === 0 ? ({ "--p": 1 } as CSSProperties) : undefined}>{s.fragment}</div>
                  ))}
                </div>
              ),
            }]}
          />
        </div>
      </div>
      <ol className="hiw-cards">
        {steps.map((s) => (
          <li key={s.n}>
            <h3><span className="hiw-n num">{String(s.n).padStart(2, "0")}</span>{s.title}</h3>
            <p>{s.body}</p>
            <div aria-hidden="true">{s.fragment}</div>
          </li>
        ))}
      </ol>
    </>
  );
}
