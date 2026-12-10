// Lesson to practice: shown on a step that teaches a scenario's concept, and nowhere else.
"use client";
import Link from "next/link";
import { useMemo } from "react";
import type { LessonSection } from "@/src/scene/lesson";
import { linkIndex, type Practice } from "./links";
import type { Terms } from "./parse";

export function PracticeChip({ stepId, sections, terms, scenarios }: { stepId: string; sections: LessonSection[]; terms: Terms; scenarios: Practice[] }) {
  const index = useMemo(() => linkIndex(sections, terms, scenarios), [sections, terms, scenarios]);
  const practice = index.practiceFor(stepId);
  if (!practice.length) return null;
  return (
    <ul className="my-3 flex flex-col items-start gap-2" aria-label="Practice for this step">
      {practice.map((p) => (
        <li key={p.id}>
          <Link href={p.href} className="t-label inline-flex min-h-11 items-center rounded-lg border border-accent bg-paper px-3 py-2 text-accent transition-colors duration-150 ease-out hover:bg-key-tint">
            Practise this: {p.title}
          </Link>
        </li>
      ))}
    </ul>
  );
}
