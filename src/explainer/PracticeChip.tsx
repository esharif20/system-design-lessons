// Lesson to practice: a step that teaches a scenario's concept offers the scenario, and a step a small
// problem is placed on offers that problem. Other steps show nothing.
"use client";
import Link from "next/link";
import { useMemo } from "react";
import type { LessonSection } from "@/src/scene/lesson";
import { linkIndex, type Practice, type Try } from "./links";
import type { Terms } from "./parse";

export function PracticeChip({ stepId, sections, terms, scenarios, tries = [] }: { stepId: string; sections: LessonSection[]; terms: Terms; scenarios: Practice[]; tries?: Try[] }) {
  const index = useMemo(() => linkIndex(sections, terms, scenarios), [sections, terms, scenarios]);
  const practice = index.practiceFor(stepId);
  const chips = [
    ...practice.map((p) => ({ id: p.id, href: p.href, label: `Practise this: ${p.title}`, tone: "border-accent text-accent" })),
    ...tries.map((t) => ({ id: t.id, href: t.href, label: `Try it: ${t.title} · ${t.minutes} min`, tone: "border-rule text-ink" })),
  ];
  if (!chips.length) return null;
  return (
    <ul className="my-3 flex flex-col items-start gap-2" aria-label="Practice for this step">
      {chips.map((c) => (
        <li key={c.id}>
          <Link href={c.href} className={`t-label inline-flex min-h-11 items-center rounded-lg border bg-paper px-3 py-2 transition-colors duration-150 ease-out hover:bg-key-tint ${c.tone}`}>
            {c.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
