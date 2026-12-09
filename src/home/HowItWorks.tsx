"use client";

import ScrollStack, { ScrollStackItem } from "@/src/ui/bits/ScrollStack";
import { STEPS } from "./steps";

// The eight steps as stacking cards. Square paper cards to match the blueprint look; with JS off the
// cards are plain stacked boxes in the page flow.
export function HowItWorks() {
  return (
    <ScrollStack useWindowScroll itemDistance={40} itemStackDistance={18} stackPosition="22%" baseScale={0.92} itemScale={0.01} dimAmount={0} smoothScroll={false} className="!h-auto">
      {STEPS.map((s) => (
        <ScrollStackItem
          key={s.n}
          itemClassName="!h-56 !rounded-none !border !border-grid-major !bg-paper !text-ink !shadow-none !p-8"
        >
          <p className="num text-sm text-accent">{String(s.n).padStart(2, "0")}</p>
          <h3 className="mt-2 text-2xl font-semibold">{s.title}</h3>
          <p className="mt-3 max-w-xl text-muted">{s.body}</p>
        </ScrollStackItem>
      ))}
    </ScrollStack>
  );
}
